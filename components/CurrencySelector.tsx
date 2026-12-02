"use client";
import {useCurrency} from "./CurrencyProvider";
export function CurrencySelector({compact=false}:{compact?:boolean}){
 const {ready}=useCurrency();
 return <div className={compact?"global-currency-selector compact":"global-currency-selector"} role="group" aria-label="Wallet and display currency">
  <button type="button" disabled={!ready} aria-pressed="true" className="active">BDT</button>
 </div>;
}
