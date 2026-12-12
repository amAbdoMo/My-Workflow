export const languages = {
  php: "PHP", css: "CSS", js: "JavaScript", ts: "TypeScript", html: "HTML", json: "JSON", text: "Plain text",
};
export type Language = keyof typeof languages;

export function detectLanguage(content: string): Language {
  // Many imported WordPress snippets are .txt files with no PHP opening tag.
  const sample = (content || "").slice(0, 8192).trimStart();
  if (/<\?php\b|<\?=/i.test(sample)) return "php";
  if (/^(?:\{\s*["}]|\[\s*(?:[{"\d\]-]|true|false|null))/.test(sample)) return "json";
  if (/^(?:<!doctype|<!--|<\/?[a-z][\w-]*[\s/>])/i.test(sample)) return "html";
  if (/\b(?:add_action|add_filter|do_action|apply_filters|wp_\w+|array_merge|array|define)\s*\(|\$\w+\s*(?:->|=>|=|\[)|\bfunction\s*\w*\s*\(\s*\$|\b(?:echo|require_once)\s*['"$(]/.test(sample)) return "php";
  if (/<(?:style|script|html|div)\b/i.test(sample)) return "html";
  if (/\b(?:interface\s+\w+\s*\{|type\s+\w+\s*=|(?:const|let)\s+\w+\s*:)/.test(sample)) return "ts";
  if (/\b(?:const|let|var|import|export|function|class)\s+[\w$]+|(?:document|window|console)\.|(?:jQuery|\$)\(|=>/.test(sample)) return "js";
  if (/@(?:media|keyframes|import|font-face|supports)\b|(?:^|[;{\n])\s*[-\w]+\s*:\s*[^;{}]+[;}]/.test(sample)) return "css";
  return "text";
}

export function snippetLanguage({ language, content }: { language?: string; content: string }): Language {
  return language && Object.hasOwn(languages, language) ? language as Language : detectLanguage(content);
}
