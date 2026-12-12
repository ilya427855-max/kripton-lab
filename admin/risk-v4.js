// Free gameplay resources only. No cash, purchases, cash-out or paid attempts.
export const CAPSULE_RULES={"classic":[[5,"CAPSULE_COLLAPSE",-160,-2],[10,"CAPSULE_ACCIDENT",-100,-1],[15,"CAPSULE_LEAK",-60,0],[20,"CAPSULE_BREACH",-30,0],[15,"CAPSULE_UNSTABLE",-10,0],[5,"CAPSULE_EMPTY",0,0],[10,"CAPSULE_RESIDUE",25,0],[8,"CAPSULE_SYNTHESIS",60,0],[6,"CAPSULE_ISOTOPE",100,1],[3,"CAPSULE_ANOMALY",180,1],[2,"CAPSULE_GOLD",300,2],[1,"CAPSULE_SINGULARITY",600,3]]};
export const EXPERIMENT_RULES={"experiment":[[3,"COLLAPSE",-220,-2],[7,"ACCIDENT",-120,-1],[15,"OVERLOAD",-70,0],[20,"CALC_ERROR",-35,0],[15,"UNSTABLE",-15,0],[5,"NO_REACTION",0,0],[12,"MINOR_SYNTHESIS",30,0],[10,"NORMAL",60,0],[7,"ISOTOPE",100,1],[3,"DISCOVERY",180,1],[2,"GREAT",350,2],[1,"QUANTUM_36",750,3]]};
const MAX=2147483647;
function securePercent(){const a=new Uint32Array(1);do{crypto.getRandomValues(a)}while(a[0]>=4294967200);return 1+a[0]%100}
export function riskOutcome(rows,xp,isotopes,percent=securePercent()){
 if(!Array.isArray(rows)||!Number.isInteger(percent)||percent<1||percent>100||!Number.isSafeInteger(xp)||xp<0||xp>MAX||!Number.isSafeInteger(isotopes)||isotopes<0||isotopes>MAX)throw Error('invalid risk inputs');
 let left=percent;for(const [weight,outcome,dx,di] of rows){left-=weight;if(left<=0){const nextXp=Math.max(0,Math.min(MAX,xp+dx)),nextIso=Math.max(0,Math.min(MAX,isotopes+di));return {outcome,xp_delta:nextXp-xp,isotopes_delta:nextIso-isotopes,xp_after:nextXp,isotopes_after:nextIso}}}
 throw Error('invalid probability table');
}
