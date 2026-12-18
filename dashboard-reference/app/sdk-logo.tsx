import { brands, type Brand } from "../lib/sdk-catalog";

const sizes={card:40,drawer:48,tab:16,tool:24,package:16} as const;
export function SDKLogo({brand,placement,decorative=false}:{brand:Brand;placement:keyof typeof sizes;decorative?:boolean}) {
  const size=sizes[placement];
  return <img className="sdk-logo" src={`/sdk-logos/${brand}.svg`} alt={decorative?"":`${brands[brand]} logo`}
    width={size} height={size} style={{width:size,height:size}} decoding="async" data-logo={brand} data-placement={placement}/>;
}
