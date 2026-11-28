import "./page.css";
import Link from "next/link";
import {SiteShell} from "@/components/SiteShell";
import {AdminRouteGuard} from "@/components/AdminRouteGuard";
export default function AdminPanel(){
 const links=[["Dashboard","/Admim-Rasedul/Rakib-Aiman-Tushar/Admin-Panel/Dashboard/"],["User Management","/Admim-Rasedul/Rakib-Aiman-Tushar/Admin-Panel/User-Management/"],["Deposit Management","/Admim-Rasedul/Rakib-Aiman-Tushar/Admin-Panel/Deposit-Management/"],["Withdrawal Management","/Admim-Rasedul/Rakib-Aiman-Tushar/Admin-Panel/Withdrawal-Management/"],["App Settings","/Admim-Rasedul/Rakib-Aiman-Tushar/Admin-Panel/App-Settings/"]];
 return <AdminRouteGuard><SiteShell><section className="panel"><span className="eyebrow">ADMINISTRATION</span><h1>Admin Panel</h1><p className="muted">Secure administration workspace.</p></section><div className="card-grid section-title">{links.map(([label,href])=><Link className="method-card" href={href} key={href}>{label} <span>›</span></Link>)}</div></SiteShell></AdminRouteGuard>;
}