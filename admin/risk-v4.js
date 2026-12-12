// Free gameplay resources only. No cash, purchases, cash-out or paid attempts.
export const CAPSULE_RULES={"stable":[[35,"CAPSULE_STABLE_LEAK",-30,0],[20,"CAPSULE_STABLE_FAILURE",-70,0],[30,"CAPSULE_STABLE_SYNTHESIS",60,0],[12,"CAPSULE_STABLE_DISCOVERY",120,1],[3,"CAPSULE_STABLE_BREAKTHROUGH",250,2]],"classic":[[40,"CAPSULE_CLASSIC_LEAK",-70,0],[25,"CAPSULE_CLASSIC_FAILURE",-150,-1],[22,"CAPSULE_CLASSIC_SYNTHESIS",120,0],[10,"CAPSULE_CLASSIC_DISCOVERY",350,2],[3,"CAPSULE_CLASSIC_BREAKTHROUGH",750,3]],"isotope":[[45,"CAPSULE_ISOTOPE_LEAK",-110,-1],[30,"CAPSULE_ISOTOPE_FAILURE",-250,-2],[17,"CAPSULE_ISOTOPE_SYNTHESIS",200,2],[7,"CAPSULE_ISOTOPE_DISCOVERY",700,4],[1,"CAPSULE_ISOTOPE_BREAKTHROUGH",1500,6]]};
export const EXPERIMENT_RULES={"experiment":[[40,"UNSTABLE",-40,0],[20,"ACCIDENT",-120,-1],[20,"NORMAL",80,0],[15,"GREAT",180,1],[4,"DISCOVERY",360,2],[1,"QUANTUM_36",800,3]],"catalyst":[[45,"UNSTABLE",-100,-2],[25,"ACCIDENT",-240,-3],[20,"NORMAL",180,-2],[8,"SUPER_SYNTHESIS",650,1],[2,"QUANTUM_36",1500,4]]};
const MAX=2147483647;
function securePercent(){const a=new Uint32Array(1);do{crypto.getRandomValues(a)}while(a[0]>=4294967200);return 1+a[0]%100}
export function riskOutcome(rows,xp,isotopes,percent=securePercent()){
 if(!Array.isArray(rows)||!Number.isInteger(percent)||percent<1||percent>100||!Number.isSafeInteger(xp)||xp<0||xp>MAX||!Number.isSafeInteger(isotopes)||isotopes<0||isotopes>MAX)throw Error('invalid risk inputs');
 let left=percent;for(const [weight,outcome,dx,di] of rows){left-=weight;if(left<=0){const nextXp=Math.max(0,Math.min(MAX,xp+dx)),nextIso=Math.max(0,Math.min(MAX,isotopes+di));return {outcome,xp_delta:nextXp-xp,isotopes_delta:nextIso-isotopes,xp_after:nextXp,isotopes_after:nextIso}}}
 throw Error('invalid probability table');
}
