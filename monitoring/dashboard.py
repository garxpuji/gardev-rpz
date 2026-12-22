import json
from pathlib import Path
ds={'type':'prometheus','uid':'${DS_PROMETHEUS}'}
dashboard=dict(uid='gardev-rpz-26',title='GarDev RPZ · Kesehatan DNS',schemaVersion=39,version=1,timezone='Asia/Jakarta',refresh='30s',tags=['GarDev','DNS','RPZ'],time={'from':'now-6h','to':'now'},panels=[],__inputs=[dict(name='DS_PROMETHEUS',type='datasource',pluginId='prometheus',pluginName='Prometheus',label='Prometheus')])
panels=dashboard['panels']
def panel(title,expr,legend,x,y,w=12,h=8,unit='short',kind='timeseries',desc='',limits=None):
    cfg={'unit':unit,'color':{'mode':'palette-classic'}}
    if limits:
        cfg['thresholds']={'mode':'absolute','steps':[{'value':v,'color':c} for v,c in limits]}
        cfg['color']={'mode':'thresholds'}
    options={'legend':{'displayMode':'table','placement':'bottom','calcs':['lastNotNull','max']},'tooltip':{'mode':'multi'}}
    if kind=='stat':
        options={'reduceOptions':{'calcs':['lastNotNull'],'values':False},'colorMode':'background','graphMode':'none','textMode':'auto'}
    if kind=='bargauge':
        options={'orientation':'horizontal','displayMode':'gradient','reduceOptions':{'calcs':['lastNotNull']}}
    panels.append(dict(id=len(panels)+1,title=title,type=kind,description=desc,datasource=ds,gridPos=dict(x=x,y=y,w=w,h=h),fieldConfig={'defaults':cfg,'overrides':[]},options=options,targets=[dict(refId='A',datasource=ds,expr=expr,legendFormat=legend,instant=kind!='timeseries',range=kind=='timeseries')]))
host='{{instance}}'
bad=[(None,'green'),(1,'red')]
ok=[(None,'red'),(1,'green')]
panel('Indeks aktif','min by(instance)(gardev_index_ok)',host,0,0,6,4,'short','stat','1 jika kedua indeks sesuai dengan state dan sinkronisasi berhasil.',ok)
panel('Probe gagal','sum by(instance)(1-gardev_probe_success)',host,6,0,6,4,'short','stat','Enam pemeriksaan melalui UDP dan TCP.',bad)
panel('Usia telemetry','time()-gardev_watch_timestamp_seconds',host,12,0,6,4,'s','stat','',[(None,'green'),(150,'orange'),(240,'red')])
panel('Domain unik','gardev_rpz_domains_total',host,18,0,6,4,'locale','stat')
panel('Usia sumber Threats','time()-gardev_rpz_zone_fetched{zone="threats"}',host,0,4,8,4,'s','stat','',[(None,'green'),(4500,'orange'),(7200,'red')])
panel('Usia sumber Base','time()-gardev_rpz_zone_fetched{zone="base"}',host,8,4,8,4,'s','stat','',[(None,'green'),(32400,'orange'),(86400,'red')])
panel('Selisih serial rilis','max by(zone)(gardev_rpz_zone_release)-min by(zone)(gardev_rpz_zone_release)','{{zone}}',16,4,8,4,'short','stat','Selisih sementara wajar saat update bergiliran.',[(None,'green'),(1,'orange')])
panel('SERVFAIL terhadap semua jawaban','100*rate(gardev_bind_servfail_total[5m])/clamp_min(rate(gardev_bind_answers_total[5m]),0.001)',host,0,8,unit='percent')
panel('Timeout resolver per detik','rate(gardev_bind_timeouts_total[5m])',host,12,8,unit='ops')
panel('Latensi probe terlama','max by(instance,transport)(gardev_probe_seconds)',host+' · {{transport}}',0,16,unit='s')
panel('Probe gagal per layanan','max by(instance,check)(1-gardev_probe_success)',host+' · {{check}}',12,16)
panel('Pemblokiran per zona','sum by(instance,zone)(increase(gardev_policy_rewrites_total[10m]))',host+' · {{zone}}',0,24,desc='Estimasi 10 menit dari journal. Kueri loopback dikecualikan.')
panel('Pemblokiran per kategori','sum by(category)(increase(gardev_policy_rewrites_total[10m]))','{{category}}',12,24,desc='Satu kategori per kecocokan. Prioritas adult, gambling, TrustPositif atau phishing, malware, cryptomining.')
panel('Durasi reload terakhir','gardev_rpz_zone_reload_seconds',host+' · {{zone}}',0,32,unit='s')
panel('Jumlah nama aktif per zona','gardev_rpz_zone_count',host+' · {{zone}}',12,32)
panel('Nama eksklusif per sumber','max by(category,source,slot)(gardev_source_exclusive)','{{category}} · {{source}} #{{slot}}',0,40,12,12,kind='bargauge',desc='Eksklusif dalam kanal Base atau Threats. Menggunakan angka terbesar di antara resolver.')
panel('Baris ditolak saat normalisasi','max by(category,source,slot)(gardev_source_rejected)','{{category}} · {{source}} #{{slot}}',12,40,12,12,kind='bargauge')
panel('Kandidat institusi per kategori','gardev_review_domains',host+' · {{category}}',0,52)
panel('Perubahan kandidat selama satu jam','increase(gardev_review_changes_total[1h])',host,12,52)
panel('Kategori dari mirror','sum by(instance)(gardev_feed_mirror)',host,0,60,8,4,'short','stat')
panel('Journal parsial','gardev_journal_partial',host,8,60,8,4,'short','stat','Sampel dapat terpotong akibat jeda monitor atau batas log.',bad)
panel('Sinkronisasi terakhir berhasil','gardev_rpz_sync_success',host,16,60,8,4,'short','stat','',ok)
panel('Jumlah domain per kategori','gardev_feed_domains',host+' · {{category}}',0,64)
panel('Usia konten tanpa perubahan','time()-gardev_rpz_category_unchanged_since_seconds',host+' · {{category}}',12,64,unit='s')
Path(__file__).with_name('grafana.json').write_text(json.dumps(dashboard,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
