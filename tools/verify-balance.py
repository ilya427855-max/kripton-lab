"""Local proposed-balance validation and reproducible baseline simulation. Not production RNG."""
import json, random, bisect, statistics
from pathlib import Path
from fractions import Fraction

P = Path(__file__).resolve().parent.parent/'admin'
C = json.loads((P/'balance.json').read_text(encoding='utf-8'))

def check_game(g):
    rows = g['outcomes']; cost = g['cost_xp']
    assert type(cost) is int and cost > 0
    assert type(g['daily_cap']) is int and g['daily_cap'] > 0
    assert g['min_balance_xp'] >= cost and g['cooldown_seconds'] >= 0
    assert len({r['id'] for r in rows}) == len(rows)
    assert all(type(r['weight_bps']) is int and r['weight_bps']>0 and type(r['payout_xp']) is int and r['payout_xp']>=0 for r in rows)
    assert sum(r['weight_bps'] for r in rows)==10000
    ev = Fraction(sum(r['weight_bps']*r['payout_xp'] for r in rows),10000)
    probs = [sum(r['weight_bps'] for r in rows if pred(r['payout_xp']))/100 for pred in (lambda x:x<cost,lambda x:x==cost,lambda x:x>cost)]
    return ev, probs

def sampler(g):
    cumulative=[]; total=0
    for r in g['outcomes']:
        total+=r['weight_bps']; cumulative.append(total)
    return lambda rng:g['outcomes'][bisect.bisect_right(cumulative,rng.randrange(10000))]['payout_xp']

def simulate(n=10000):
    # Illustrative cohorts; no existing data, achievements, quests, events or actual time windows.
    # Assume each simulated day can have spaced capsule actions; spendable starts at 250.
    rng=random.Random(3607)
    results=[]
    cap, exp=C['capsule'], C['experiment']; cs, es=sampler(cap),sampler(exp)
    for name,active_probability,chat,cat,attempts,exp_prob in [('low',.25,10,0,0,.2),('medium',.65,30,12,1,.65),('high',.95,60,34,3,1)]:
        balances=[250]*n; lifetime=[250]*n; days=[0]*n
        for day in range(1,366):
            for i in range(n):
                if rng.random()>=active_probability:continue
                earned=chat+cat+10; days[i]+=1; balances[i]+=earned; lifetime[i]+=earned
                for _ in range(attempts):
                    if balances[i]<cap['min_balance_xp']:break
                    net=cs(rng)-cap['cost_xp'];balances[i]+=net;lifetime[i]+=max(net,0)
                if balances[i]>=exp['min_balance_xp'] and rng.random()<exp_prob:
                    net=es(rng)-exp['cost_xp'];balances[i]+=net;lifetime[i]+=max(net,0)
                assert balances[i]>=0
            if day in (30,90,180,365):
                s=sorted(balances); results.append(dict(cohort=name,days=day,p10=s[int(n*.1)],p50=s[n//2],p90=s[int(n*.9)],mean=round(statistics.mean(s),2),below_250_pct=round(100*sum(x<250 for x in s)/n,2),mean_kr36_earned=round(statistics.mean(x//3 for x in days),2)))
    return results

if __name__=='__main__':
    a=C['activity'];assert a['chat_daily_cap_xp']+a['active_day_xp']+a['cat_interaction_daily_xp']+a['cat_sample_daily_xp']+a['cat_trust_daily_xp']==a['base_daily_cap_xp']==104
    for key,expected in [('capsule',Fraction(6935,100)),('experiment',Fraction(312,10))]:
        g=C[key]; ev,probs=check_game(g);assert ev==expected
        print(f'{key}: payout {float(ev):.2f}, net {float(ev-g["cost_xp"]):+.2f}, RTP {float(ev/g["cost_xp"]*100):.2f}%, loss/even/profit {probs}')
    print('PASS: configuration math, bounds, baseline daily cap')
    print('Simulation: 3 illustrative cohorts x 10,000 users, seed 3607; not live forecast.')
    for r in simulate():print(json.dumps(r,ensure_ascii=False))
