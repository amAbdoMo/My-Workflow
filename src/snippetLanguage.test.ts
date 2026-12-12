import { detectLanguage, snippetLanguage } from "./snippetLanguage";

test.each([
  ["add_filter('woocommerce_states', 'custom_states');", "php"],
  ["function change( $states ) { return $states; }", "php"],
  ["<div><?php echo $name; ?></div>", "php"],
  ["<script>document.querySelector('h1')</script>", "html"],
  ["selector .button:hover { color: var(--accent); }", "css"],
  ["$('#open').on('click', toggle);", "js"],
  ["const answer: number = 42;", "ts"],
  ['{"language": "PHP", "script": "console.log(1)"}', "json"],
  ["Notes for the next update", "text"],
  ["", "text"],
])("detects the syntax for %s", (content, language) => {
  expect(detectLanguage(content)).toBe(language);
});

test("manual syntax wins and unknown modes fall back to detection", () => {
  const content = "console.log('hi')";
  expect(snippetLanguage({ language: "text", content })).toBe("text");
  expect(snippetLanguage({ language: "unknown", content })).toBe("js");
});
