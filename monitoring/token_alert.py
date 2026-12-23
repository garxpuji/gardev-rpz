"""Notify on transitions using only GitHub response metadata."""
import json,os,time,sys
from pathlib import Path

def status(now,metadata):
    seconds=metadata.get('expires',0)-now
    if metadata.get('expires') and seconds<=0:return 'kedaluwarsa'
    if not 0<=now-metadata.get('checked',0)<600:return 'pemeriksaan gagal selama 10 menit atau lebih'
    if not metadata.get('expires'):return 'tanggal kedaluwarsa tidak diketahui'
    for days in (1,3,7,14):
        if seconds<=days*86400:return f'sisa waktu maksimal {days} hari'
    return 'OK'

def main():
    from publisher_alert import telegram
    try:metadata=json.loads(Path('/var/lib/gardev-dispatch/health.json').read_text())
    except (OSError,ValueError):metadata={}
    current=status(int(time.time()),metadata)
    path=Path(os.environ['STATE_DIRECTORY'])/'token-status'
    prior=path.read_text() if path.exists() else 'OK'
    print('Token GitHub',current,metadata.get('expires',0))
    if '--check' in sys.argv:return
    if prior!=current:
        label='RECOVERY' if current=='OK' else 'PROBLEM'
        telegram('sendMessage',{'text':f'GarDev RPZ | {label} | Token GitHub publisher | {current}'})
    tmp=path.with_suffix('.tmp')
    tmp.write_text(current)
    tmp.replace(path)
if __name__=='__main__':main()
