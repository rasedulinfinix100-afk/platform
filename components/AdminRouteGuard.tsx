"use client";
import {useEffect,useState} from "react";
import {useRouter} from "next/navigation";
import {useAuth} from "./AuthProvider";
import {adminRequest} from "./adminApi";
export function AdminRouteGuard({children}:{children:React.ReactNode}) {
  const {isAuthenticated,isReady}=useAuth();
  const router=useRouter();
  const [status,setStatus]=useState<"checking"|"allowed"|"denied">("checking");
  useEffect(()=>{
    let live=true;
    if(!isReady)return;
    if(!isAuthenticated){setStatus("denied");router.replace("/Client/Auth/Login/");return;}
    adminRequest<{isAdmin:boolean}>({action:"session.check"})
      .then(result=>{if(live)setStatus(result.isAdmin?"allowed":"denied");})
      .catch(()=>{if(live)setStatus("denied");});
    return()=>{live=false;};
  },[isReady,isAuthenticated,router]);
  if(status!=="allowed") return <main className="admin-guard-state" role="status">{status==="checking"?"Verifying administrator access…":"Administrator access required."}</main>;
  return <>{children}</>;
}
