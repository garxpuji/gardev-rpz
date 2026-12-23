import json
from pathlib import Path
from dashboard import dashboard,panels,panel,host
panels.clear()
dashboard.update(uid='gardev-upstream-264',title='GarDev RPZ · Upstream DNS')
def rate(name):
    return 'rate(gardev_bind_'+name+'_total[5m])'
for i,(title,expr,unit) in enumerate([
    ('Timeout per kueri upstream','100*'+rate('timeouts')+'/clamp_min('+rate('upstream')+',0.001)','percent'),
    ('SERVFAIL ke klien','100*'+rate('servfail')+'/clamp_min('+rate('answers')+',0.001)','percent'),
    ('Cache hit','100*'+rate('hits')+'/clamp_min('+rate('hits')+'+'+rate('misses')+',0.001)','percent'),
    ('Fetch aktif','gardev_bind_fetches','short'),
    ('Kueri upstream',rate('upstream'),'ops'),
    ('Retry',rate('retry'),'ops'),
    ('REFUSED dari upstream',rate('refused'),'ops'),
    ('SERVFAIL dari upstream',rate('upstream_servfail'),'ops'),
    ('Validasi gagal',rate('valfail'),'ops'),
    ('RTT upstream per kelompok ms',rate('rtt'),'ops'),
    ('Jeda rilis ke penerapan pertama','gardev_publisher_apply_seconds','s'),
    ('Latensi probe terlama','max by(instance)(gardev_probe_seconds)','s'),
    ('Label acak unik terbanyak per domain','gardev_pattern_peak','short'),
    ('Domain yang perlu ditinjau','gardev_pattern_suspects','short'),
    ('Sampel terlambat atau terbatas','gardev_pattern_stale','short'),
    ('Kueri dalam sampel UDP','gardev_pattern_observed','short'),
    ('Kueri upstream per interval','gardev_upstream_count','short'),
    ('Ambang rasio terlampaui','gardev_ratio_alarm','short')
]):
    panel(title,expr,host+(' · {{bucket}}' if i==9 else ''),i%3*8,i//3*7,8,7,unit)
Path(__file__).with_name('upstream.json').write_text(json.dumps(dashboard,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
