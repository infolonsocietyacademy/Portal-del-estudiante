"""Reproducible local simulation and read-only validation of actual demo journals."""
from __future__ import annotations
import argparse
import json
from pathlib import Path
import sqlite3
import tempfile
import time
from copy_bot import Blocked, Paper
from local_execution import LocalEngine
from local_store import SQLiteState, metrics_for
from scenario import Quotes, example_config, snap, source


def simulation(count=100):
    cfg=example_config();f=cfg['followers'][0]
    with tempfile.TemporaryDirectory(prefix='olfx_v3_sim_') as directory:
        path=Path(directory)/'simulation.sqlite'
        state=SQLiteState(path,Path(directory)/'legacy.json',cfg,'paper',f)
        broker=Paper(Quotes(),state.follower(f['id']))
        engine=LocalEngine(cfg,state,lambda:None,'paper')
        def sync(*positions):
            value=snap(*positions);value['detected_mono']=time.perf_counter()
            engine.sync(f,value,broker)
        sync()
        for n in range(count):
            sell=n%2==1
            p=source(identifier=9001+n,ticket=9001+n,type=int(sell),sl=2502 if sell else 2498,tp=2495 if sell else 2505,price_open=2500 if sell else 2500.1)
            sync(p);sync(p)
            assert len(broker.positions())==1
            p['sl']=2501 if sell else 2499
            p['tp']=2494 if sell else 2506
            sync(p)
            p['volume']=.1
            sync(p);sync(p)
            assert broker.positions()[0]['volume']==.05
            sync();sync()
            assert not broker.positions()
        duplicate=state.db.execute('SELECT count(*)-count(distinct fingerprint) FROM journal').fetchone()[0]
        uncertain=state.db.execute("SELECT count(*) FROM journal WHERE status='uncertain'").fetchone()[0]
        metrics=metrics_for(path)
        assert duplicate==uncertain==0 and metrics['broker'] is None
        result={'environment':'local simulated broker; NOT XeroHost/MT5 demo','trades':count,
                'duplicate_intents':duplicate,'uncertain_intents':uncertain,'real_orders_sent':0,'metrics':metrics}
        state.close()
        return result


def verify_demo(base):
    checks={'buy':False,'sell':False,'partial_close':False,'full_close':False,'sl_tp':False,'break_even':False}
    count=0
    for path in Path(base).glob('*.demo/*.sqlite'):
        with sqlite3.connect(path) as db:
            if db.execute("SELECT count(*) FROM journal WHERE status='uncertain'").fetchone()[0]:
                raise Blocked('Existe una intención demo incierta: requiere revisión, nunca reenvío automático')
            prices={}
            for body, in db.execute("SELECT body FROM journal WHERE status='confirmed' ORDER BY occurred_at"):
                a=json.loads(body)['action'];count+=1
                if a['kind']=='open':
                    checks['buy' if a['side']==0 else 'sell']=True;prices[a['magic']]=a['price']
                if a['kind']=='close':
                    checks['partial_close' if a['volume']<a['before_volume'] else 'full_close']=True
                if a['kind']=='stops':
                    checks['sl_tp']=True
                    if abs(a['sl']-prices.get(a['magic'],-1))<1e-8:
                        checks['break_even']=True
            for body, in db.execute('SELECT body FROM state'):
                if any(data.get('pending') for data in json.loads(body)['followers'].values()):
                    raise Blocked('Hay solicitudes demo sin reconciliar')
    return {'environment':'MT5 demo journal; operator must confirm broker history','confirmed_actions':count,
            'checks':checks,'passed':all(checks.values()),'live_enabled':False}


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--simulation',action='store_true');parser.add_argument('--demo-verify',action='store_true');parser.add_argument('--output')
    args=parser.parse_args()
    if args.demo_verify:
        from local_runtime import BASE
        result=verify_demo(BASE)
    else:
        result=simulation()
    body=json.dumps(result,indent=2,allow_nan=False)
    if args.output:
        Path(args.output).write_text(body,encoding='utf-8')
    print(body)
    if args.demo_verify and not result['passed']:
        raise SystemExit('Prueba demo incompleta. Ejecución real continúa bloqueada.')
