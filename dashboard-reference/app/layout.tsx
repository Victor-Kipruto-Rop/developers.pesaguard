import { NotificationProvider } from "./notifications";
import type { Metadata } from "next";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "./styles.css";
import "./request-logs.css";
export const metadata: Metadata = {
 title:"PesaGuard Developer | Frontend prototype",
 description:"Reference dashboard with sample data only.",
 robots:{ index:false, follow:false },
};
export default function RootLayout({ children }: Readonly<{children:React.ReactNode}>) {
 return <html lang="en"><body><NotificationProvider>{children}</NotificationProvider></body></html>;
}
