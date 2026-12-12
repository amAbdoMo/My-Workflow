import { useLayoutEffect, useRef, useState } from "react";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab, selectAll } from "@codemirror/commands";
import { bracketMatching, foldGutter, foldKeymap, HighlightStyle, indentOnInput, syntaxHighlighting } from "@codemirror/language";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { php } from "@codemirror/lang-php";
import { openSearchPanel, search, searchKeymap } from "@codemirror/search";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, placeholder } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import { PanelLeftClose, PanelLeftOpen, Search, WrapText } from "lucide-react";
import { detectLanguage, languages, snippetLanguage } from "./snippetLanguage";
import WorkspaceSelect from "./WorkspaceSelect";
import "./SnippetCode.css";

const palette = HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.processingInstruction], color: "var(--syntax-violet)" },
  { tag: [t.variableName, t.attributeName, t.propertyName], color: "var(--syntax-blue)" },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.definition(t.propertyName), t.tagName], color: "var(--syntax-mint)" },
  { tag: [t.className, t.typeName, t.labelName, t.namespace], color: "var(--syntax-gold)" },
  { tag: [t.string, t.regexp, t.attributeValue], color: "var(--syntax-peach)" },
  { tag: [t.number, t.bool, t.null, t.unit, t.color, t.atom, t.constant(t.variableName)], color: "var(--syntax-rose)" },
  { tag: [t.operator, t.angleBracket, t.special(t.string)], color: "var(--syntax-cyan)" },
  { tag: t.comment, color: "var(--syntax-comment)", fontStyle: "italic" },
]);

const modes = {
  html: html(), php: php(), phpBody: php({ plain: true }), css: css(), js: javascript(),
  ts: javascript({ typescript: true }), json: json(), text: [],
};
const syntax = new Compartment();
const wrapping = new Compartment();

interface Props {
  content: string;
  language?: string;
  onChange?: (value: string) => void;
  onLanguage?: (value: string) => void;
  onSave?: () => void;
  mobile: boolean;
}

export default function SnippetCode(props: Props) {
  const { content, language, onLanguage } = props;
  const editing = Boolean(props.onChange);
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const latest = useRef(props);
  const [wide, setWide] = useState(false);
  const [wrapPreference, setWrap] = useState<boolean>();
  const wrap = wrapPreference ?? props.mobile;
  const detected = detectLanguage(content);
  const lang = language ? snippetLanguage(props) : detected;
  const mode = lang === "php" && !/<\?(?:php\b|=)/i.test(content) ? "phpBody" : lang;
  const lines = content.split(/\r\n?|\n/).length;

  useLayoutEffect(() => { latest.current = props; });

  // One view per open snippet. Reconfiguring the parser must preserve selection and undo history.
  useLayoutEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      doc: latest.current.content,
      extensions: [
        EditorState.readOnly.of(!editing), EditorView.editable.of(editing),
        EditorView.contentAttributes.of({
          "aria-label": editing ? "Code" : "Code preview", tabindex: "0", spellcheck: "false",
          autocorrect: "off", autocapitalize: "off", dir: "ltr",
        }),
        lineNumbers(), foldGutter(), bracketMatching(), syntaxHighlighting(palette),
        syntax.of([]), wrapping.of([]), search({ top: true, literal: true }),
        keymap.of([...searchKeymap, ...foldKeymap, { key: "Mod-a", run: selectAll }]),
        editing ? [
          history(), indentOnInput(), closeBrackets(), highlightActiveLine(), highlightActiveLineGutter(),
          placeholder("Paste or type your code…"),
          keymap.of([
            { key: "Mod-s", run: () => { latest.current.onSave?.(); return true; } },
            ...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab,
          ]),
          EditorView.updateListener.of(update => {
            if (update.docChanged) latest.current.onChange?.(update.state.doc.toString());
          }),
        ] : [],
      ],
    });
    editor.current = view;
    return () => { view.destroy(); editor.current = null; };
  }, [editing]);

  useLayoutEffect(() => {
    editor.current?.dispatch({ effects: syntax.reconfigure(modes[mode]) });
  }, [mode]);

  useLayoutEffect(() => {
    editor.current?.dispatch({ effects: wrapping.reconfigure(wrap ? EditorView.lineWrapping : []) });
  }, [wrap]);

  useLayoutEffect(() => {
    const view = editor.current;
    if (view && view.state.doc.toString() !== content.replace(/\r\n?/g, "\n")) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: content } });
    }
  }, [content]);

  return (
    <div className="snippet-code" data-wide={wide || undefined}>
      <div className="code-tools">
        {onLanguage ? (
          <WorkspaceSelect label="Code language" value={language || ""} onChange={onLanguage}
            options={[{ value: "", label: "Auto · " + languages[detected] },
              ...Object.entries(languages).map(([value, label]) => ({ value, label }))]} />
        ) : (
          <span className="code-language"><span className="code-planet" aria-hidden="true" />{languages[lang]}</span>
        )}
        <span className="code-size">{lines} {lines === 1 ? "line" : "lines"}</span>
        <div className="code-commands">
          <button type="button" aria-label="Find in code" title="Find in code (Ctrl+F)"
            onClick={() => { if (editor.current) openSearchPanel(editor.current); }}><Search /></button>
          <button type="button" aria-label="Wrap lines" title="Wrap lines" aria-pressed={wrap}
            onClick={() => setWrap(!wrap)}><WrapText /></button>
          {!editing && <button type="button" className="code-expand" aria-label={wide ? "Show snippet library" : "Hide snippet library"}
            title={wide ? "Show snippet library" : "Hide snippet library"} onClick={() => setWide(!wide)}>
            {wide ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>}
        </div>
      </div>
      <div className="code-surface" ref={host} />
    </div>
  );
}
