"""Task Scheduler entry point: no console or interactive prompt, including on errors."""
import logging
from logging.handlers import RotatingFileHandler
import multiprocessing as mp
import os
from pathlib import Path
import sys
import time
from copy_bot import Blocked, atomic_json

HOME=Path(os.environ.get('LOCALAPPDATA',str(Path.home())))
BASE=HOME/'OLFXCopy'/'v3'


def run_background():
    try:
        from local_runtime import main
        main()
        return 0
    except Exception as exc:
        folder=HOME/'OLFXCopy'/'logs';folder.mkdir(parents=True,exist_ok=True)
        handler=RotatingFileHandler(folder/'v3-background.log',maxBytes=2_000_000,backupCount=3,encoding='utf-8')
        handler.setFormatter(logging.Formatter('%(asctime)s %(levelname)s %(message)s'))
        logger=logging.getLogger('olfx.copy.background');logger.addHandler(handler)
        detail=str(exc) if isinstance(exc,Blocked) else type(exc).__name__
        logger.error('V3 detenido: %s',detail)
        handler.close();logger.removeHandler(handler)
        atomic_json(BASE/'last-background-error.json',{'time':time.time(),'error':detail})
        return 1


if __name__=='__main__':
    mp.freeze_support()
    sys.exit(run_background())
