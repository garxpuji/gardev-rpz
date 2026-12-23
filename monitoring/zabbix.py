import json,uuid
from pathlib import Path
name='GarDev RPZ 2.6'
root='vfs.file.contents[/var/lib/prometheus/node-exporter/gardev_watch.json]'
def uid(key):
    return uuid.UUID(bytes=uuid.uuid5(uuid.NAMESPACE_URL,'gardev-rpz/26/'+key).bytes,version=4).hex
def trigger(title,expr,severity):
    return dict(uuid=uid(title),name='GarDev RPZ Â· '+title,expression=expr,priority=severity,tags=[dict(tag='service',value='gardev-rpz')])
items=[dict(uuid=uid('master'),name='GarDev RPZ Â· snapshot',key=root,delay='1m',history='1d',trends='0',value_type='TEXT',
    triggers=[trigger('Telemetry tidak tersedia',f'nodata(/{name}/{root},5m)=1','HIGH')])]
def item(key,title,rule=None,priority='WARNING',units='',kind='UNSIGNED'):
    path='/'+name+'/gardev.'+key
    i=dict(uuid=uid(key),name='GarDev RPZ Â· '+title,key='gardev.'+key,type='DEPENDENT',delay='0',history='7d',trends='90d',value_type=kind,
        master_item=dict(key=root),preprocessing=[dict(type='JSONPATH',parameters=['$.'+key])])
    if units:i['units']=units
    if rule:i['triggers']=[trigger(title,rule.replace('KEY',path),priority)]
    items.append(i)
item('timestamp','Monitor tidak menulis data selama 4 menit','now()-last(KEY)>240','HIGH','unixtime')
item('failed','Probe DNS gagal tiga kali berturut-turut','min(KEY,#3)>0 and count(KEY,5m)>=3','HIGH')
item('servfail_pct','SERVFAIL di atas 3 persen selama 5 menit','min(KEY,5m)>3 and count(KEY,6m)>=5','AVERAGE','%','FLOAT')
item('timeouts','Jumlah timeout upstream pada interval')
item('timeout_pct','Rasio timeout upstream',units='%',kind='FLOAT')
item('upstream_count','Kueri upstream pada interval')
item('probe_max','Latensi probe maksimum',units='s',kind='FLOAT')
item('ratio_alarm','Rasio timeout tinggi atau disertai dampak klien','min(KEY,#3)=1 and count(KEY,4m)>=3','WARNING')
items[-1]['triggers'][0]['uuid']=uid('Lebih dari 60 timeout upstream per menit')
item('pattern_peak','Puncak label acak unik per domain')
item('pattern_observed','Kueri upstream yang diamati')
item('pattern_stale','Sampel subdomain terlambat atau terbatas','min(KEY,#3)>0 and count(KEY,4m)>=3','WARNING')
item('pattern_suspects','Pola subdomain acak tanpa jawaban berulang','min(KEY,#2)>0 and count(KEY,3m)>=2','WARNING')
item('timeout','Timeout probe DNS berulang','min(KEY,#2)>0 and count(KEY,4m)>=2','AVERAGE')
item('servfail','SERVFAIL probe DNS')
item('wrong','Jawaban probe tidak sesuai')
item('drift','Serial rilis berbeda atau data pembanding hilang 25 menit','min(KEY,25m)>0 and count(KEY,26m)>=24','AVERAGE')
item('review_changes','Daftar kandidat institusi berubah','change(KEY)>0','INFO')
for z,limit in [('base',32400),('threats',4500)]:
    item(z+'_age',z+' melewati batas usia feed',f'last(KEY)>{limit}','AVERAGE','s')
    item(z+'_ok',z+' gagal sinkron atau indeks berbeda','max(KEY,#2)=0 and count(KEY,4m)>=2','HIGH')
    item(z+'_release',z+' serial rilis')
    item(z+'_hash',z+' hash kebijakan')
item('feed_missing','Telemetry kategori tidak lengkap selama tiga pemeriksaan','min(KEY,#3)>0 and count(KEY,5m)>=3','AVERAGE')
item('publisher_age','Publisher Threats terlambat lebih dari 50 menit','last(KEY)>3000','WARNING','s')
item('publisher_failed','Build Threats gagal','last(KEY)=1','HIGH')
item('publisher_api','Monitor publisher atau API tidak tersedia','min(KEY,#3)>0 or nodata(KEY,15m)=1','AVERAGE')
item('publisher_error','Threats gagal unduh (1), validasi (2) atau penerapan (3)','last(KEY)>0','HIGH')
item('deferred','Pembaruan tertunda karena kapasitas','last(KEY)=1','WARNING')
item('quarantined','Kandidat pembaruan dikarantina','last(KEY)=1','HIGH')
group='Templates/Applications'
doc={'zabbix_export':{'version':'7.0','template_groups':[dict(uuid='a571c0d144b14fd4a87a9d9b2aa9fcd6',name=group)],
    'templates':[dict(uuid=uid('template'),template=name,name=name,groups=[dict(name=group)],items=items)]}}
Path(__file__).with_name('zabbix.json').write_text(json.dumps(doc,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print(len(items),sum(len(i.get('triggers',[])) for i in items))
