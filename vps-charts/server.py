"""OLFX Charts read-only MT5 gateway. Separate process and terminal from Copy.
TLS terminates at a reverse proxy. No trading, login, account switching, DB writes
or agent tokens. Browser JWT is sent only in the first encrypted WS frame.
"""
from __future__ import annotations
import asyncio
import json
import os
import time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import httpx
from websockets.asyncio.server import serve

SUPABASE = 'https://xanhhfashgkyrvphprts.supabase.co'
KEY = 'sb_publishable_JQ9TWOn3GvY2nTth0JLHIQ_AtTgwz8B'
ASSETS = {'XAUUSD','GC','MGC','NAS100','NQ','MNQ','US30','XAGUSD','EURUSD','USDJPY','BTCUSD'}
FRAMES = {'1m':1,'5m':5,'15m':15,'30m':30,'1H':16385,'4H':16388,'1D':16408}
MAX_CLIENTS = 100

def read_config(path):
    cfg = json.loads(Path(path).read_text(encoding='utf-8'))
    if not cfg.get('dedicated_terminal'):
        raise ValueError('Use a dedicated MT5 terminal; shared Copy/Connect terminal is blocked.')
    if not cfg.get('provider') or not cfg.get('origins') or not cfg.get('mt5_path'):
        raise ValueError('Configure provider, origins and dedicated mt5_path.')
    if (cfg.get('private_only') is True or cfg.get('access_mode')=='portal_members') and (not cfg.get('account_login') or not cfg.get('account_server')):
        raise ValueError('Private preview requires an identified MT5 account.')
    for asset, item in cfg.get('symbols', {}).items():
        if asset not in ASSETS or not item.get('broker_symbol'):
            raise ValueError('Invalid explicit symbol mapping')
        if item.get('price_basis') not in ('bid','last'):
            raise ValueError('Specify bid or last price basis.')
        if cfg.get('access_mode')!='portal_members' and cfg.get('private_only') is not True and (item.get('realtime') is not True or not item.get('distribution_reference')):
            raise ValueError('Every enabled symbol needs verified real-time feed and distribution rights.')
    return cfg

class Gateway:
    def __init__(self, cfg, mt5):
        self.cfg, self.mt5 = cfg, mt5
        self.executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix='charts-mt5')
        self.history, self.current, self.clients = {}, {}, set()
        self.refresh_locks = {}
        self.http = httpx.AsyncClient(timeout=8, trust_env=False)

    async def call_mt(self, fn, *args):
        return await asyncio.get_running_loop().run_in_executor(self.executor, fn, *args)

    async def authorized(self, token):
        headers = {'apikey':KEY, 'Authorization':'Bearer '+token}
        user = await self.http.get(SUPABASE+'/auth/v1/user', headers=headers)
        if user.status_code != 200:
            return False
        uid = user.json().get('id')
        if not uid:
            return False
        response = await self.http.get(SUPABASE+'/rest/v1/profiles', headers=headers,
            params={'id':'eq.'+uid,'select':'role,status,market_data_enabled'})
        if response.status_code != 200 or not response.json():
            return False
        p = response.json()[0]
        if self.cfg.get('private_only') is True and self.cfg.get('access_mode')!='portal_members':
            return p.get('role')=='admin' and p.get('status')=='active'
        return (p.get('role')=='admin' and p.get('status')=='active') or (p.get('market_data_enabled') is True and p.get('status') in ('active','approved'))

    def read_market(self, asset, frame, count=1500):
        """Executed in one dedicated MT5 thread; never touches another terminal."""
        item=self.cfg['symbols'][asset]
        symbol=item['broker_symbol']
        terminal=self.mt5.terminal_info()
        if terminal is None or not terminal.connected:
            if not self.mt5.initialize(path=self.cfg['mt5_path']):
                raise RuntimeError('Terminal MT5 desconectado.')
        expected = self.cfg.get('account_login')
        if expected:
            account = self.mt5.account_info()
            if account is None or str(account.login) != str(expected) or str(account.server) != self.cfg.get('account_server'):
                raise RuntimeError('El terminal cambió de cuenta. Feed detenido.')
        info=self.mt5.symbol_info(symbol)
        if info is None or not self.mt5.symbol_select(symbol, True):
            raise RuntimeError('Símbolo no disponible en el terminal del proveedor.')
        # Exchange futures must have their own explicit contract, not XAU/NAS aliases.
        if asset in {'GC','MGC','NQ','MNQ'} and not info.expiration_time:
            raise RuntimeError('Se requiere un contrato de futuros verificable, no un CFD.')
        if info.expiration_time and info.expiration_time < time.time():
            raise RuntimeError('Contrato vencido. Actualiza el contrato del proveedor.')
        basis=item.get('price_basis','bid')
        # MT5 chart_mode is 0 for bid and 1 for last. Reject mismatches rather
        # than labeling broker bid candles as exchange trade candles.
        expected_mode=1 if basis=='last' else 0
        if getattr(info,'chart_mode',expected_mode) != expected_mode:
            raise RuntimeError('La base de precios no coincide con las velas del broker.')
        tick=self.mt5.symbol_info_tick(symbol)
        rates=self.mt5.copy_rates_from_pos(symbol, FRAMES[frame], 0, count)
        if rates is None or tick is None:
            raise RuntimeError('No hay cotizaciones disponibles del proveedor.')
        if expected:
            account=self.mt5.account_info()
            if account is None or str(account.login)!=str(expected) or str(account.server)!=self.cfg.get('account_server'):
                raise RuntimeError('La cuenta cambió durante la lectura. Datos rechazados.')
        bars=[{k:int(r[k]) if k=='time' else float(r[k]) for k in ('time','open','high','low','close')} for r in rates]
        return bars, int(tick.time_msc)

    async def refresh(self, asset, frame, force=False):
        key=(asset,frame)
        # Concurrent subscribers share one MT5 read, including the first load.
        lock=self.refresh_locks.setdefault(key,asyncio.Lock())
        async with lock:
            cached=self.current.get(key)
            now=time.monotonic()
            if not force and cached and now-cached['checked']<.5:
                return cached
            # Reload history after inactivity/outage to fill missing candles.
            full=not cached or now-cached['checked']>30
            bars,tick_time=await self.call_mt(self.read_market,asset,frame,1500 if full else 2)
            if not full:
                merged={b['time']:b for b in cached['bars']}
                merged.update({b['time']:b for b in bars})
                bars=sorted(merged.values(),key=lambda b:b['time'])[-1500:]
            value={'checked':time.monotonic(),'bars':bars,'tick_time':tick_time}
            self.current[key]=value
            return value

    async def send_market(self, sub, message):
        try:
            async with asyncio.timeout(1):
                await sub['ws'].send(message)
        except Exception:
            try:
                async with asyncio.timeout(1):
                    await sub['ws'].close()
            except Exception:
                pass

    async def poll(self):
        while True:
            keys={(x['symbol'],x['frame']) for x in self.clients}
            for asset,frame in keys:
                try:
                    value=await self.refresh(asset,frame)
                    msg={'type':'bar','symbol':asset,'timeframe':frame,'bar':value['bars'][-1] if value['bars'] else None,'tick_time':value['tick_time']}
                except Exception:
                    msg={'type':'error','message':'Sin precios disponibles en el terminal del proveedor.'}
                # Slow browsers cannot delay every other subscriber serially.
                encoded=json.dumps(msg,separators=(',',':'))
                await asyncio.gather(*(self.send_market(sub,encoded)
                    for sub in list(self.clients)
                    if sub['symbol']==asset and sub['frame']==frame))
            await asyncio.sleep(.5)

    async def handle(self, ws):
        sub=None
        try:
            if len(self.clients)>=MAX_CLIENTS:
                await ws.close(1013,'Capacity');return
            async with asyncio.timeout(10):
                request=json.loads(await ws.recv())
                token=request.get('token','')
                if request.get('type')!='auth' or not isinstance(token,str) or len(token)>10000 or not await self.authorized(token):
                    await ws.close(4401,'Unauthorized');return
            asset,frame=request.get('symbol'),request.get('timeframe')
            if asset not in self.cfg.get('symbols',{}) or frame not in FRAMES:
                await ws.send(json.dumps({'type':'error','message':'Activo sin feed autorizado disponible.'}))
                await ws.close(4404,'Unavailable');return
            item=self.cfg['symbols'][asset]
            await ws.send(json.dumps({'type':'ready','provider':self.cfg['provider'],'broker_symbol':item['broker_symbol'],'price_basis':item['price_basis'],'private_only':self.cfg.get('private_only') is True and self.cfg.get('access_mode')!='portal_members','access_mode':self.cfg.get('access_mode','configured')}))
            value=await self.refresh(asset,frame)
            await ws.send(json.dumps({'type':'history','symbol':asset,'timeframe':frame,'bars':value['bars']}))
            # A dictionary wrapped in an identity-hashed record for active subscriptions.
            sub=Subscription(ws=ws,symbol=asset,frame=frame)
            self.clients.add(sub)
            last_auth=time.monotonic();messages=[]
            while True:
                # Authorization checked even when client is idle; fail closed on errors.
                try:
                    async with asyncio.timeout(5):
                        raw=await ws.recv()
                except TimeoutError:
                    raw=None
                now=time.monotonic()
                if now-last_auth>=30:
                    if not await self.authorized(token):
                        await ws.close(4403,'Access revoked');return
                    last_auth=now
                if raw is not None:
                    messages=[t for t in messages if now-t<10];messages.append(now)
                    if len(messages)>20:
                        await ws.close(1008,'Rate limit');return
                    msg=json.loads(raw)
                    if msg.get('type')=='ping' and isinstance(msg.get('id'),str) and len(msg['id'])<=64:
                        await ws.send(json.dumps({'type':'pong','id':msg['id']}))
        except Exception:
            # Never log auth frames, credentials or tokens.
            await ws.close(1011,'Feed unavailable')
        finally:
            if sub is not None:self.clients.discard(sub)

class Subscription(dict):
    __hash__=object.__hash__
    __eq__=object.__eq__

async def health_status(gateway, cfg, connection, request):
    if request.path == '/health':
        def check():
            terminal=gateway.mt5.terminal_info();account=gateway.mt5.account_info()
            return bool(terminal and terminal.connected and account and str(account.login)==str(cfg.get('account_login')) and str(account.server)==cfg.get('account_server'))
        connected=await gateway.call_mt(check)
        response=connection.respond(200 if connected else 503,json.dumps({'service':'OLFX Charts','mt5_connected':connected,'enabled_symbols':len(cfg.get('symbols',{}))}))
        response.headers['Content-Type']='application/json'
        return response
    return None

async def main():
    import MetaTrader5 as mt5
    cfg=read_config(os.environ.get('OLFX_CHARTS_CONFIG','settings.json'))
    gateway=Gateway(cfg,mt5)
    if not await gateway.call_mt(lambda:mt5.initialize(path=cfg['mt5_path'])):
        raise RuntimeError('No se pudo abrir el terminal MT5 dedicado.')
    try:
        async with serve(gateway.handle,'127.0.0.1',8765,origins=cfg['origins'],process_request=lambda connection, request: health_status(gateway,cfg,connection,request),max_size=16384,max_queue=8,ping_interval=20,ping_timeout=20,compression=None):
            print('OLFX Charts: gateway read-only ready on loopback 8765; WSS reverse proxy required.')
            await gateway.poll()
    finally:
        await gateway.http.aclose()
        await gateway.call_mt(mt5.shutdown)
        gateway.executor.shutdown(wait=True)

if __name__=='__main__':asyncio.run(main())
