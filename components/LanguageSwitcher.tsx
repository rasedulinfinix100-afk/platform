"use client";
import {useLanguage} from "./LanguageProvider";
export function LanguageSwitcher(){const {language,setLanguage}=useLanguage();return <button type="button" className="language-switch" onClick={()=>setLanguage(language==="en"?"bn":"en")} aria-label={language==="en"?"Change language":"ভাষা পরিবর্তন করুন"} aria-live="polite">{language==="en"?"বাংলা":"English"}</button>}
