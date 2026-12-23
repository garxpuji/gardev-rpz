"""Read-only Zabbix publisher events, one Telegram message per transition."""
import os, json, subprocess, sys, urllib.parse, urllib.request
from pathlib import Path

dashboard_url=os.getenv('GARDEV_DASHBOARD_URL','').rstrip('/')
hosts=os.getenv('GARDEV_HOST_IDS','').split(',')
media=os.getenv('GARDEV_MEDIA_ID','')
recipient=os.getenv('GARDEV_USER_ID','')
def validate():
    if len(hosts)!=2 or not all(n.isdecimal() for n in [*hosts,media,recipient]):
        raise ValueError('Configure two host IDs, Telegram media and recipient')
    if not dashboard_url.startswith('https://'):raise ValueError('Configure dashboard URL')
cursor=Path('/var/lib/gardev-publisher-alert/cursor')
labels={'publisher_age':'Rilis Threats terlambat (>50 menit)','publisher_failed':'Build Threats gagal',
        'publisher_api':'API atau pemantauan publisher terganggu','publisher_error':'Unduh, validasi atau penerapan Threats gagal'}
if os.getenv('GARDEV_UPDATE_TELEGRAM')=='1':
    labels.update(deferred='Pembaruan ditunda karena kapasitas',quarantined='Kandidat pembaruan dikarantina')
labels.update(ratio_alarm='Rasio timeout upstream tinggi selama tiga pemeriksaan',
              pattern_suspects='Pola subdomain acak berulang, perlu tinjauan lokal',
              pattern_stale='Sampel subdomain terlambat atau terbatas')
def sql(query):
    return subprocess.check_output(['mysql','-NB','zabbix','-e',query],text=True).strip()

def advance(n):
    tmp=cursor.with_suffix('.new')
    tmp.write_text(str(int(n)))
    tmp.replace(cursor)

class LocalOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args):return None

def telegram(method,values):
    validate()
    token=sql(f"select p.value from media_type_param p join media_type t using(mediatypeid) where p.mediatypeid={media} and t.status=0 and p.name='api_token'")
    chat=sql(f"select sendto from media where userid={recipient} and mediatypeid={media} and active=0")
    if not token or not chat.lstrip('-').isdigit():raise RuntimeError('Invalid media')
    body=urllib.parse.urlencode(dict(values,chat_id=chat)).encode()
    try:
        with urllib.request.build_opener(LocalOnly).open('https://api.telegram.org/bot'+token+'/'+method,body,timeout=10) as r:
            if not json.load(r)['ok']: raise ValueError()
    except Exception as e:
        raise RuntimeError('Telegram unavailable '+type(e).__name__) from None

def message(host,key,value,event):
    dashboard='gardev-publisher-263' if key.startswith('publisher_') else 'gardev-upstream-264'
    if key in ('deferred','quarantined'):dashboard='gardev-performance-268'
    return f'GarDev RPZ | {"PROBLEM" if value=="1" else "RECOVERY"} | {host}\nTrigger: {labels[key]}\nZabbix #{event}\n{dashboard_url}/d/{dashboard}'

def main():
    validate()
    targets={}
    for line in sql(f"""select distinct f.triggerid,h.host,i.key_ from functions f join items i using(itemid)
        join hosts h using(hostid) join triggers t using(triggerid)
        where h.hostid in ({','.join(hosts)}) and i.key_ like 'gardev.%' and h.status=0 and t.status=0""").splitlines():
        tid,host,key=line.split('\t')
        if key[7:] in labels: targets[int(tid)]=(host,key[7:])
    if sum(key.startswith('publisher_') for host,key in targets.values())!=8:raise RuntimeError('Check publisher trigger inventory')
    if '--check' in sys.argv:
        telegram('getChat',{})
        for target in targets.values():
            for state in ['0','1']:assert 'GarDev' in message(*target,state,1)
        print(len(targets),'triggers, Telegram destination OK')
        return
    if not cursor.exists():
        advance(sql('select max(eventid) from events'))
        return
    last=int(cursor.read_text())
    ids=','.join(map(str,targets))
    events=sql(f"""select e.eventid,e.objectid,e.value,exists(select 1 from event_suppress s where s.eventid=e.eventid)
        from events e join triggers t on t.triggerid=e.objectid where e.name=t.description and e.source=0 and e.object=0 and e.objectid in ({ids}) and e.eventid>{last} order by e.eventid limit 50""")
    for row in events.splitlines():
        eid,tid,value,suppressed=row.split('\t')
        if suppressed=='0':
            telegram('sendMessage',{'text':message(*targets[int(tid)],value,eid),'disable_web_page_preview':'true'})
            print('sent event',eid)
        advance(eid)
if __name__=='__main__': main()
