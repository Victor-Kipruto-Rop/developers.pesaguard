import { useEffect, useState } from "react";

// Developer API OpenAPI: GET /api/v1/status is public and needs no credentials.
// These use built-in HTTP clients, not claims about published PesaGuard SDKs.
const examples = [
  { language: "Java", code: [
    'var base = System.getenv("PESAGUARD_API_URL");',
    'var request = HttpRequest.newBuilder()',
    '    .uri(URI.create(base + "/api/v1/status"))',
    '    .GET().build();',
    'var response = HttpClient.newHttpClient().send(',
    '    request, HttpResponse.BodyHandlers.ofString());',
    'System.out.println(response.statusCode());',
  ] },
  { language: "Python", code: [
    'import os',
    'from urllib.request import urlopen',
    '',
    'base = os.environ["PESAGUARD_API_URL"]',
    'with urlopen(base + "/api/v1/status", timeout=10) as response:',
    '    print(response.status)',
  ] },
  { language: "TypeScript", code: [
    'const base = process.env.PESAGUARD_API_URL;',
    'if (!base) throw new Error("Set PESAGUARD_API_URL");',
    '',
    'const response = await fetch(base + "/api/v1/status", {',
    '  signal: AbortSignal.timeout(10_000),',
    '});',
    'console.log(response.status);',
  ] },
  { language: "Go", code: [
    'base := os.Getenv("PESAGUARD_API_URL")',
    'client := &http.Client{Timeout: 10 * time.Second}',
    'response, err := client.Get(base + "/api/v1/status")',
    'if err != nil { log.Fatal(err) }',
    'defer response.Body.Close()',
    'fmt.Println(response.StatusCode)',
  ] },
  { language: "PHP", code: [
    '$base = getenv("PESAGUARD_API_URL");',
    '$request = curl_init($base . "/api/v1/status");',
    'curl_setopt_array($request, [',
    '    CURLOPT_RETURNTRANSFER => true,',
    '    CURLOPT_TIMEOUT => 10,',
    ']);',
    'curl_exec($request);',
    'echo curl_getinfo($request, CURLINFO_RESPONSE_CODE);',
  ] },
  { language: "C#", code: [
    'var baseUrl = Environment.GetEnvironmentVariable(',
    '    "PESAGUARD_API_URL");',
    'using var client = new HttpClient();',
    'client.Timeout = TimeSpan.FromSeconds(10);',
    'using var response = await client.GetAsync(',
    '    baseUrl + "/api/v1/status");',
    'Console.WriteLine((int)response.StatusCode);',
  ] },
] as const;

export function HeroApiExample() {
  const [active, setActive] = useState(0);
  const [autoPlay, setAutoPlay] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const stopForReducedMotion = () => { if (motion.matches) setAutoPlay(false); };
    motion.addEventListener("change", stopForReducedMotion);
    return () => motion.removeEventListener("change", stopForReducedMotion);
  }, []);
  useEffect(() => {
    if (!autoPlay || focused || hovered) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setActive(index => (index + 1) % examples.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [autoPlay, focused, hovered]);
  const example = examples[active];
  return (
    <section className="java-console hero-api-example" aria-label="Developer API request examples"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}>
      <div className="api-window-top">
        <span className="window-dots" aria-hidden="true"><i /><i /><i /></span>
        <span>{example.language.toUpperCase()} REQUEST</span>
        <button type="button" className="hero-api-toggle" onClick={() => setAutoPlay(value => !value)}>
          {autoPlay ? "Pause rotation" : "Play rotation"}
        </button>
      </div>
      <div className="hero-api-languages" role="group" aria-label="Example language">
        {examples.map((item, index) => (
          <button key={item.language} type="button" aria-pressed={active === index}
            onClick={() => { setActive(index); setAutoPlay(false); }}>{item.language}</button>
        ))}
      </div>
      <div className="api-code hero-api-code" tabIndex={0} role="region" aria-label={example.language + " request code"}>
        <div key={example.language} className="hero-api-code-content">
          {example.code.map((line, index) => (
            <div key={index}><span className="code-muted" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><code>{line}</code></div>
          ))}
        </div>
      </div>
      <div className="api-window-foot">HTTP examples · Set PESAGUARD_API_URL to your Developer API origin</div>
    </section>
  );
}
