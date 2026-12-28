import parsePhoneNumber,{getCountries,getCountryCallingCode,type CountryCode} from "libphonenumber-js/min";
export type {CountryCode};
export const DEFAULT_COUNTRY:CountryCode="NG";
const names=new Intl.DisplayNames(["en"],{type:"region"});
export const PHONE_COUNTRIES=getCountries().map(code=>({code,name:names.of(code)||code,dialCode:getCountryCallingCode(code)})).sort((a,b)=>a.name.localeCompare(b.name,"en"));
export function normalizePhone(raw:string,country:CountryCode=DEFAULT_COUNTRY,allowLegacy=false):string{
 const input=raw.trim();if(!input||input.length>48||!/^\+?[\d\s().-]+$/.test(input))return "";
 const parsed=parsePhoneNumber(input,{defaultCountry:country,extract:false});
 if(parsed&&!parsed.ext&&parsed.isPossible()&&/^\+[1-9]\d{6,14}$/.test(parsed.number))return parsed.number;
 const explicit=input.replace(/[\s().-]/g,"");
 return allowLegacy&&/^\+[1-9]\d{9,14}$/.test(explicit)?explicit:"";
}
export function splitInternational(value:string,fallback:CountryCode=DEFAULT_COUNTRY):{country:CountryCode;local:string}{
 const parsed=parsePhoneNumber(value,{defaultCountry:fallback,extract:false});const country=parsed?.country||fallback;
 return {country,local:parsed&&parsed.countryCallingCode===getCountryCallingCode(country)?parsed.nationalNumber:value};
}
