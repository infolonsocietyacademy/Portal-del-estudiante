"""TEST DOUBLE ONLY. SQLite exchange for multiprocessing tests; never contacts MT5."""
from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3
import time
from types import SimpleNamespace
from scenario import SPEC

ACCOUNT_TRADE_MODE_DEMO=0
ACCOUNT_MARGIN_MODE_RETAIL_HEDGING=2
TRADE_ACTION_DEAL=1
TRADE_ACTION_SLTP=6
ORDER_TIME_GTC=0
ORDER_FILLING_FOK=0
TRADE_RETCODE_DONE=10009
LOGIN=None
SERVER=None
PATH=None


class Info(SimpleNamespace):
    def _asdict(self):return vars(self)


def connection():
    return sqlite3.connect(os.environ['OLFX_TEST_EXCHANGE'],timeout=5)


def initialize(path,**options):
    global LOGIN,SERVER,PATH
    LOGIN=options['login'];SERVER=options['server'];PATH=str(Path(path).parent)
    with closing(connection()) as db, db:db.execute('INSERT INTO initializations VALUES(?)',(LOGIN,))
    return True


def shutdown():pass
def account_info():return Info(login=LOGIN,server=SERVER,equity=10000,trade_mode=0,margin_mode=2,trade_allowed=True,trade_expert=True)
def terminal_info():return Info(connected=True,path=PATH,trade_allowed=True,tradeapi_disabled=False)
def symbol_select(*_):return True
def symbol_info(_):return Info(**SPEC)
def symbol_info_tick(_):return Info(bid=2500,ask=2500.1,time_msc=int(time.time()*1000))
def order_calc_profit(side,symbol,volume,price,sl):return abs(price-sl)*100*volume
def order_check(_):return Info(retcode=0)


def positions_get():
    with closing(connection()) as db, db:rows=db.execute('SELECT body FROM positions WHERE login=?',(LOGIN,)).fetchall()
    return [Info(**json.loads(row[0])) for row in rows]


def order_send(request):
    started=time.perf_counter()
    if str(LOGIN)==os.environ.get('OLFX_TEST_SLOW_LOGIN'):
        time.sleep(.35)
    with closing(connection()) as db, db:
        rows=[json.loads(r[0]) for r in db.execute('SELECT body FROM positions WHERE login=?',(LOGIN,))]
        if request['action']==TRADE_ACTION_SLTP:
            p=next(p for p in rows if p['ticket']==request['position']);p.update(sl=request['sl'],tp=request['tp'])
        elif 'position' in request:
            p=next(p for p in rows if p['ticket']==request['position']);p['volume']=round(p['volume']-request['volume'],8)
            rows=[p for p in rows if p['volume']>0]
        else:
            ticket=LOGIN*1000+len(rows)+1
            rows.append({'identifier':ticket,'ticket':ticket,'symbol':request['symbol'],'type':request['type'],
                         'volume':request['volume'],'sl':request['sl'],'tp':request['tp'],'magic':request['magic']})
        db.execute('DELETE FROM positions WHERE login=?',(LOGIN,))
        db.executemany('INSERT INTO positions VALUES(?,?)',[(LOGIN,json.dumps(p)) for p in rows])
        db.execute('INSERT INTO sends VALUES(?,?,?,?)',(LOGIN,request['action'],started,time.perf_counter()))
    return Info(retcode=10009)
