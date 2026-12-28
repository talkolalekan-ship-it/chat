"use client";
import {useEffect,useId,useRef,useState} from "react";
import {DEFAULT_COUNTRY,PHONE_COUNTRIES,normalizePhone,splitInternational,type CountryCode} from "@/lib/phone";
export default function PhoneNumberInput({value,onChange,label="Phone number",required=true,allowLegacy=false,disabled=false}:{value:string;onChange:(value:string)=>void;label?:string;required?:boolean;allowLegacy?:boolean;disabled?:boolean}){
 const id=useId(),tel=useRef<HTMLInputElement>(null);
 const [country,setCountry]=useState<CountryCode>(DEFAULT_COUNTRY),[local,setLocal]=useState(""),[search,setSearch]=useState("");
 const lastEmitted=useRef(value);
 const selected=PHONE_COUNTRIES.find(c=>c.code===country)!;
 const query=search.trim().toLowerCase();const options=PHONE_COUNTRIES.filter(c=>!query||c.code===country||c.name.toLowerCase().includes(query)||("+"+c.dialCode).includes(query)||c.code.toLowerCase()===query);
 useEffect(()=>{if(value!==lastEmitted.current){const p=value?splitInternational(value):{country:DEFAULT_COUNTRY,local:""};setCountry(p.country);setLocal(p.local);lastEmitted.current=value}},[value]);
 const normalized=normalizePhone(local,country,allowLegacy);
 useEffect(()=>{tel.current?.setCustomValidity(local.trim()&&!normalized?"Enter a valid phone number for this country.":"")},[local,normalized]);
 function emit(raw:string,next:CountryCode){const n=normalizePhone(raw,next,allowLegacy);lastEmitted.current=n;tel.current?.setCustomValidity(raw.trim()&&!n?"Enter a valid phone number for this country.":"");onChange(n)}
 function type(raw:string){if(raw.startsWith("+")){const canonical=normalizePhone(raw,country,allowLegacy);if(canonical){const p=splitInternational(canonical,country);if(normalizePhone(p.local,p.country,allowLegacy)===canonical){setCountry(p.country);setLocal(p.local);emit(p.local,p.country);return}}}setLocal(raw);emit(raw,country)}
 return <fieldset className="phone-number-field" disabled={disabled}>
  <legend>{label}</legend>
  <label htmlFor={id+"-search"} className="phone-country-search">Find country<input id={id+"-search"} type="search" value={search} placeholder="Search country or code" onChange={e=>setSearch(e.target.value)}/></label>
  <label htmlFor={id+"-country"}>Country code<select id={id+"-country"} autoComplete="tel-country-code" value={country} onChange={e=>{const next=e.target.value as CountryCode;setCountry(next);setSearch("");const raw=local.startsWith("+")?"":local;setLocal(raw);emit(raw,next)}}>{options.map(c=><option key={c.code} value={c.code}>{c.name} (+{c.dialCode})</option>)}</select></label>
  <label htmlFor={id+"-number"}>Number<div className="phone-local"><span aria-hidden="true">+{selected.dialCode}</span><input ref={tel} id={id+"-number"} type="tel" inputMode="tel" autoComplete="tel-national" required={required} value={local} onChange={e=>type(e.target.value)} placeholder="Enter phone number" maxLength={48}/></div></label>
 </fieldset>
}
