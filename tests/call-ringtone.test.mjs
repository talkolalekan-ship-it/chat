import test from 'node:test';import assert from 'node:assert/strict';import {ringtonePulses} from '../lib/call-ringtone.ts';
test('original effects have bounded pulse durations, pitch and volume',()=>{
 for(const style of ['classic','soft','digital','ringback'])for(const p of ringtonePulses(style)){assert(p.at+p.duration<1.5);assert(p.level>0&&p.level<=.1);assert(p.frequencies.every(f=>f>=300&&f<1500));}
 assert.notDeepEqual(ringtonePulses('classic'),ringtonePulses('ringback'));
});
