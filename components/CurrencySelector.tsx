"use client";
import {useCurrency} from "./CurrencyProvider";
export function CurrencySelector({compact=false}:{compact?:boolean}){
 const {currency,setCurrency,ready}=useCurrency();
 return <div className={compact?"global-currency-selector compact":"global-currency-selector"} role="group" aria-label="Wallet and display currency">
  <button type="button" disabled={!ready} aria-pressed={currency==="BDT"} className={currency==="BDT"?"active":""} onClick={()=>setCurrency("BDT")}>BDT</button>
  <button type="button" disabled={!ready} aria-pressed={currency==="USDT"} className={currency==="USDT"?"active":""} onClick={()=>setCurrency("USDT")}>USDT</button>
 </div>;
}
