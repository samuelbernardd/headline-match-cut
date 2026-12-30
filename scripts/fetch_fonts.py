"""Rebuilds assets/app/fonts.css from Google Fonts. Only needed when changing typefaces."""
import pathlib,re,urllib.request,base64,json
UA={'User-Agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'}
F={'anton':('Anton','400'),'league':('Oswald','700'),'playfair':('Playfair Display','900'),'oldstd':('Old Standard TT','700'),'oldstdr':('Old Standard TT','400'),
'caslon':('Libre Caslon Display','400'),'dmserif':('DM Serif Display','400'),'instr':('Instrument Serif','400'),'bodoni':('Libre Bodoni','700'),
'archblk':('Archivo Black','400'),'worksans':('Work Sans','900'),'intert':('Inter Tight','800'),'inter':('Inter Tight','400..600'),'schib':('Schibsted Grotesk','700'),
'elite':('Special Elite','400'),'courier':('Courier Prime','400'),'courierb':('Courier Prime','700'),
'garamond':('EB Garamond','500'),'basker':('Libre Baskerville','700'),'crimson':('Crimson Pro','400'),
'alfa':('Alfa Slab One','400'),'zilla':('Zilla Slab','700'),'bevan':('Bevan','400'),
'caveat':('Caveat','700'),'grace':('Covered By Your Grace','400'),'nothing':('Nothing You Could Do','400'),
'fell':('IM Fell English','400'),'fellsc':('IM Fell Great Primer SC','400'),
'abril':('Abril Fatface','400'),'krona':('Krona One','400'),'instri':('Instrument Serif','ital@1'),'playi':('Playfair Display','ital,wght@1,700'),'cormo':('Cormorant Garamond','300'),'newsl':('Newsreader','300')}
out=[];tot=0
for k,(n,w) in F.items():
    css=urllib.request.urlopen(urllib.request.Request('https://fonts.googleapis.com/css2?family=%s:%s&display=block'%(n.replace(' ','+'),w if '@' in w else 'wght@'+w),headers=UA)).read().decode()
    b=[x for x in css.split('/*') if x.startswith(' latin */')][-1]
    u=re.search(r'url\((.*?)\)',b).group(1)
    d=urllib.request.urlopen(urllib.request.Request(u,headers=UA)).read();tot+=len(d)
    print(k,len(d))
    out.append("@font-face{font-family:'mc-%s';font-weight:%s;font-display:block;src:url(data:font/woff2;base64,%s) format('woff2')}"%(k,w.replace('..',' ') if '..' in w else 'normal',base64.b64encode(d).decode()))
open(pathlib.Path(__file__).resolve().parent.parent/'assets/app/fonts.css','w').write('\n'.join(out));print(tot)
