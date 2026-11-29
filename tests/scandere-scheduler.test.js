/* Regression for the reference's duplicate RAF chain during camera motion. */
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'../js/scandere-reference.js'),'utf8');
const animate=source.match(/^function animate\(now\)\{.*\}$/m)?.[0],wake=source.match(/^function wake\(ms=0\)\{.*\}$/m)?.[0];assert.ok(animate&&wake);
let requests=0;const sandbox={performance:{now:()=>100},document:{hidden:false},requestAnimationFrame:()=>++requests};
vm.createContext(sandbox);vm.runInContext(`let raf=0,visible=true,disposed=false,sequence=null,motionUntil=1000;function draw(){wake(150);}${animate}\n${wake}\nanimate(100);`,sandbox);
assert.equal(requests,1,'draw() and animate() must share a single pending frame');
sandbox.document.hidden=true;vm.runInContext('animate(200);wake(150);',sandbox);assert.equal(requests,1,'Hidden page must not schedule rendering');
console.log('PASS: one animation frame chain and no rendering requests while hidden.');
const select=source.match(/^function select\(id\)\{.*\}$/m)?.[0];assert.ok(select);
const clicks={draws:0,panels:0,transitions:0,wakes:0};const selection={clicks};vm.createContext(selection);
vm.runInContext(`let selected='core',activePoint='point1';const reduce={matches:false},engine={startTransition(){clicks.transitions++;}};function byId(id){return {type:id==='point1'?'point':'core'};}function panel(){clicks.panels++;}function draw(){clicks.draws++;}function wake(){clicks.wakes++;}${select}\nselect('point1');select('point1');`,selection);
assert.equal(clicks.draws,0,'Selecting a node must not render inline in the input handler');assert.equal(clicks.wakes,1);assert.equal(clicks.transitions,1);assert.equal(clicks.panels,1,'Repeated selection does not rebuild the panel');
