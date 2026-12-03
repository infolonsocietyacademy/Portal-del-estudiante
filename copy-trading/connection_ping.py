"""Measure authenticated HTTPS round trips from this computer, never the browser."""
import time


def measure_ping(token, request, clock=time.perf_counter):
    started=clock()
    request(token, {'action':'agent-ping'})
    elapsed=round((clock()-started)*1000)
    if not 0<=elapsed<=60000:
        raise ValueError('Invalid connection measurement')
    request(token, {'action':'agent-ping','ping_ms':elapsed})
    return elapsed


def ping_loop(token, request, stop):
    while not stop.is_set():
        started=time.monotonic()
        try:
            measure_ping(token,request)
        except Exception:
            # An unavailable measurement expires server-side; copying has its own gate.
            pass
        stop.wait(max(0.2,5-(time.monotonic()-started)))
