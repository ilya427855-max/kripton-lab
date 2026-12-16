"""Rebuild the original KR36 Orbit uppercase face for the station.
Python 3.12, fonttools[woff] 4.69.1 and skia-pathops 0.9.2. No downloaded outlines.
Run from the repository root. SVG-like strokes use a 700-unit cap height.
"""
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path
import pathops as po
P = po.Path
def shape(d, width=123):
    a=P()
    parse_path(d, a.getPen())
    if width:
        a.stroke(width,po.LineCap.BUTT_CAP,po.LineJoin.MITER_JOIN,3)
    a.convertConicsToQuads(.4)
    return po.simplify(a,clockwise=True)
def merge(*parts):
    a=P()
    for part in parts:
        a.addPath(part)
    return po.simplify(a,clockwise=True)
def f(d):
    return shape(d,0)
def oval(x=62,y=55,w=510,h=590,r=182):
    return shape(f'M{x+r} {y}H{x+w-r}Q{x+w} {y} {x+w} {y+r}V{y+h-r}Q{x+w} {y+h} {x+w-r} {y+h}H{x+r}Q{x} {y+h} {x} {y+h-r}V{y+r}Q{x} {y} {x+r} {y}Z')
def leg(d,weight=123):
    return shape(d,weight)
def reflect(pic,dx):
    result=P()
    pic.draw(TransformPen(result.getPen(),(-1,0,0,1,dx,0)))
    return po.simplify(result,clockwise=True)
arts={}
def g(chars,*parts,sides=47):
    pic=merge(*[shape(x) if isinstance(x,str) else x for x in parts])
    for c in chars:arts[c]=(pic,sides)
# Every character uses the same broad shoulder, open counters and level terminals.
g('АA',f('M0 700L247 0H426L673 700H536L336 112L137 700Z'),leg('M137 498H533',110),sides=20)
g('BВ', 'M62 700V62H385Q535 62 535 201Q535 340 385 340H62M385 340Q562 340 562 489Q562 638 398 638H62',sides=44)
g('CС','M554 230Q554 55 363 55H256Q62 55 62 260V431Q62 645 256 645H365Q558 645 558 468',sides=42)
g('D','M62 638V62H320Q562 62 562 305V394Q562 638 320 638Z')
g('EЕ','M544 62H62V638H552',leg('M62 342H488',111))
g('F','M62 700V62H546',leg('M62 356H479',116))
g('G','M558 222Q558 55 366 55H253Q62 55 62 266V434Q62 645 253 645H373Q561 645 561 465V392H324')
g('HН','M62 0V700M549 0V700','M62 343H549',sides=54)
g('I','M62 0V700',sides=63)
g('J','M490 0V444Q490 645 293 645H242Q62 645 62 452',sides=38)
g('KК','M62 0V700M62 343H265',f('M206 340L452 0H608L354 339L624 700H465Z'),sides=40)
g('L','M62 0V638H531',sides=42)
g('MМ','M62 700V62H122L367 526H400L645 62H705V700',sides=54)
g('N','M62 700V62H121L507 638H565V0',sides=53)
g('OО',oval())
g('PР','M62 700V62H370Q546 62 546 238Q546 419 370 419H62')
g('Q',oval(),f('M342 437H482L681 700H536Z'))
g('R','M62 700V62H370Q546 62 546 229Q546 391 375 391H62',f('M269 365H420L631 700H475Z'),sides=41)
g('S','M523 213Q523 55 354 55H240Q69 55 69 198Q69 318 207 332L388 354Q539 373 539 495Q539 645 365 645H232Q62 645 62 487',sides=44)
g('TТ','M0 62H603M302 62V700',sides=24)
g('U','M62 0V435Q62 645 265 645H355Q559 645 559 435V0')
g('V',f('M0 0H138L335 581L534 0H670L418 700H249Z'),sides=15)
g('W','M64 0L195 638H236L404 116H440L607 638H649L782 0',sides=29)
g('XХ',f('M0 0H156L326 244L500 0H652L408 341L667 700H506L325 437L145 700H-9L246 342Z'),sides=16)
g('Y',f('M0 0H148L336 315L527 0H671L399 438V700H273V438Z'),sides=12)
g('Z','M15 62H518V97L62 598V638H558',sides=34)
# Cyrillic.
g('Б','M547 62H62V638H384Q549 638 549 483Q549 325 385 325H62')
g('Г','M62 700V62H539')
g('Д','M62 820V638H695V820M139 637Q211 490 211 62H602V638',sides=28)
g('Ё',arts['Е'][0],leg('M177 -182V-56M407 -182V-56',116))
g('Ж','M438 0V700M173 343H702',f('M7 0H156L369 342L142 700H-10L220 340Z M868 0H720L506 342L733 700H890L655 340Z'),sides=18)
g('З','M62 208Q62 55 237 55H356Q517 55 517 193Q517 334 355 334H193M355 334Q547 334 547 488Q547 645 356 645H224Q62 645 62 484')
g('И',reflect(arts['N'][0],627),sides=53)
g('Й',arts['И'][0],leg('M172 -186Q172 -77 312 -77Q454 -77 454 -186',87),sides=53)
g('Л','M0 642H19Q140 642 154 466L184 62H571V700',sides=37)
g('П','M62 700V62H546V700',sides=54)
g('У',f('M0 0H145L329 353L509 0H646L367 547Q295 700 152 700H34V579H130Q210 579 257 485Z'),sides=21)
g('Ф','M387 -6V706',oval(62,112,650,473,199),sides=37)
g('Ц','M62 0V638H570V0M565 638H660V820',sides=48)
g('Ч','M62 0V199Q62 377 242 377H550M550 0V700')
g('Ш','M62 0V638H796V0M429 0V637',sides=53)
g('Щ',arts['Ш'][0],'M776 638H885V820')
g('Ь','M62 0V638H378Q550 638 550 462Q550 286 378 286H62')
g('Ъ','M0 62H196V638H512Q684 638 684 462Q684 286 512 286H196')
g('Ы',arts['Ь'][0],'M729 0V700',sides=52)
g('Э',reflect(arts['C'][0],620),leg('M209 346H564',111))
g('Ю','M62 0V700M62 343H304',oval(304,55,493,590,185))
g('Я',reflect(arts['R'][0],631))
# Numerals and display punctuation.
g('0',oval(62,55,468,590,210),leg('M268 372L326 321',91))
g('1','M32 231L246 62H277V700',sides=72)
g('2','M62 241Q62 55 251 55H324Q507 55 507 206Q507 314 379 369L196 446Q62 501 62 609V638H545')
g('3','M17 62H492V90L287 313H356Q524 313 524 478Q524 645 340 645H239Q62 645 62 489')
g('4','M452 700V0M347 14L62 404V471H609',sides=29)
g('5','M515 62H99L79 324L252 288H346Q522 288 522 466Q522 645 343 645H249Q62 645 62 492')
g('6','M518 200Q518 55 345 55H257Q62 55 62 282V442Q62 645 250 645H344Q525 645 525 471Q525 299 347 299H256Q62 299 62 453')
g('7','M0 62H514V100L215 674',sides=35)
g('8',oval(64,55,441,285,140),oval(50,340,469,305,143))
g('9','M67 501Q67 645 244 645H322Q525 645 525 420V258Q525 55 336 55H246Q62 55 62 228Q62 400 241 400H332Q525 400 525 248')
g('-',leg('M0 370H344',104),sides=72)
g('+',leg('M0 367H471M236 131V603',105))
g('.',f('M0 567H133V700H0Z'),sides=65)
g('!',f('M0 0H146L124 472H22Z M6 566H140V700H6Z'),sides=60)
g(':',leg('M62 171V305M62 566V700',130),sides=70)
g('/',leg('M39 779L338 -85',96),sides=48)
g('?',leg('M62 223Q62 55 239 55H327Q502 55 502 202Q502 286 405 328L342 356Q266 388 266 470M266 565V700'))
def build():
    fb=FontBuilder(1000,isTTF=True)
    chars={ord(c):'u'+format(ord(c),'04X') for c in arts}
    chars[32]='space'
    order=['.notdef']+list(chars.values())
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(chars)
    glyphs={};metrics={}
    for num,name in {**chars,-1:'.notdef'}.items():
        pen=TTGlyphPen(None)
        adv=302
        if num!=32:
            pic,margin=arts[chr(num)] if num>=0 else (shape('M0 70H380V630H0Z',60),58)
            left,top,right,bottom=pic.bounds
            cv=Cu2QuPen(pen,0.7)
            transform=TransformPen(cv,(1,0,0,-1,margin-left,700))
            pic.draw(transform)
            adv=round(right-left+2*margin)
        metrics[name]=(adv,margin if num!=32 else 0)
        glyphs[name]=pen.glyph()
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=940,descent=-230)
    fb.setupOS2(sTypoAscender=940,sTypoDescender=-230,sTypoLineGap=0,usWinAscent=940,usWinDescent=230,sCapHeight=700,sxHeight=500,usWeightClass=720)
    fb.setupNameTable(dict(familyName='KR36 Orbit',styleName='Bold',uniqueFontIdentifier='KRIPTON LAB:Orbit:1.0',fullName='KR36 Orbit Bold',psName='KR36Orbit-Bold',version='Version 1.000',designer='KRIPTON LAB'))
    fb.setupPost()
    fb.setupMaxp()
    # Pairs where the open diagonal otherwise leaves a visible gap.
    pairs={}
    for one,two,value in [('АA','ТТTVУY',-42),('ТГTVY','АAЛД',-44),('Г','ОФС',-20),('L','TVY',-44),('РP','AАЛД',-39),('РААТTVWYР','.',-33),('ТT','СОФO',-10)]:
        for a in one:
            for b in two:pairs[(a,b)]=value
    features='feature kern {\n'+'\n'.join(f'pos {chars[ord(a)]} {chars[ord(b)]} {val};' for (a,b),val in pairs.items())+'\n} kern;'
    fb.addOpenTypeFeatures(features)
    fb.font.recalcTimestamp=False
    fb.font['head'].created=fb.font['head'].modified=3869769600
    fb.font.flavor='woff2'
    path=Path('source/orbit-36.woff2')
    fb.save(path)
    print('KR36 Orbit',len(chars),'code points,',path.stat().st_size,'bytes')
if __name__=='__main__':build()
