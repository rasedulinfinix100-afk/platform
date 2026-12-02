"use client";
import {createContext,useCallback,useContext,useEffect,useMemo,useState} from "react";
import type {Currency} from "@/lib/financialApi";
const KEY="lotto-display-currency";
type CurrencyContextValue={currency:Currency;setCurrency:(value:Currency)=>void;ready:boolean};
const CurrencyContext=createContext<CurrencyContextValue>({currency:"BDT",setCurrency:()=>{},ready:false});
export function CurrencyProvider({children}:{children:React.ReactNode}){
 const [currency,setValue]=useState<Currency>("BDT");const [ready,setReady]=useState(false);
 useEffect(()=>{try{const saved=localStorage.getItem(KEY);if(saved==="BDT")setValue("BDT");}finally{setReady(true);}},[]);
 const setCurrency=useCallback((_value:Currency)=>{setValue("BDT");try{localStorage.setItem(KEY,"BDT");}catch{}},[]);
 const value=useMemo(()=>({currency,setCurrency,ready}),[currency,setCurrency,ready]);
 return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}
export function useCurrency(){return useContext(CurrencyContext);}
