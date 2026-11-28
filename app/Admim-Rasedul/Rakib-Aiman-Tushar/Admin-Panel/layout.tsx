import {AdminRouteGuard} from "@/components/AdminRouteGuard";
import {AdminShell} from "@/components/AdminShell";
export default function AdminLayout({children}:{children:React.ReactNode}){return <AdminRouteGuard><AdminShell>{children}</AdminShell></AdminRouteGuard>}
