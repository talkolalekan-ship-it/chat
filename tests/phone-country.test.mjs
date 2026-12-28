import assert from "node:assert/strict";
import {test} from "node:test";
import {normalizePhone,PHONE_COUNTRIES,splitInternational,DEFAULT_COUNTRY} from "../lib/phone.ts";
test("Nigeria default strips domestic trunk prefix",()=>{assert.equal(DEFAULT_COUNTRY,"NG");assert.equal(normalizePhone("08012345678"),"+2348012345678");assert.equal(normalizePhone("8012345678"),"+2348012345678")});
test("switch country, preserve international paste",()=>{assert.equal(normalizePhone("07911123456","GB"),"+447911123456");assert.equal(normalizePhone("+1 (202) 555-0123","NG"),"+12025550123");const p=splitInternational("+12025550123");assert.equal(p.country,"US");assert.equal(normalizePhone(p.local,p.country),"+12025550123")});
test("reject partial, malformed and extensions",()=>{for(const raw of ["123","+234000","abc","+2348012345678 ext 4","++2348012345678"])assert.equal(normalizePhone(raw),"")});
test("country list has country name and dial code",()=>{assert.ok(PHONE_COUNTRIES.length>200);assert.equal(PHONE_COUNTRIES.find(c=>c.code==="NG").dialCode,"234");assert.equal(PHONE_COUNTRIES.find(c=>c.code==="GB").dialCode,"44")});
