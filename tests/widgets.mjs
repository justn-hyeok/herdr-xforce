import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read = name => readFileSync(new URL("../mods/xforce-widgets/"+name+".js",import.meta.url),"utf8")
  .replace(/^import .*$/gm,"").replace(/export /g,"");
const mock={};
const api = new Function("shared","exec",read("order")+read("widgets")+
  "\nreturn {visible,providerRows,cursorUsage};")(key=>mock[key],async()=>({code:0,stdout:JSON.stringify([
    {provider:"cursor",usage:{primary:{usedPercent:42}}}
  ])}));
assert.deepEqual(api.visible(["mac","cursor","claude","agy","codex"]),["mac"]);
mock["xfPublic.stripOrder"]=["codex","mac"];
mock["xfPublic.stripHidden.v1"]=["cursor"];
assert.deepEqual(api.visible(["mac","cursor","codex"]),["codex","mac"]);
mock["usage-limits.state"]={codex:{report:{status:"ok",windows:[{durationSec:18000,percent:0},{durationSec:604800,percent:71}]}}};
assert.deepEqual(api.providerRows("codex").map(a=>a[1]),[0,71]);
assert.equal(api.providerRows("claude")[0][1],undefined);
assert.equal(api.providerRows("cursor",await api.cursorUsage())[0][1],42);
console.log("Visibility, order and usage feeds passed");
