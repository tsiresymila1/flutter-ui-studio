import { describe, expect, it } from "vitest";
import { call, list, named, positional, printExpr, raw } from "./dart-ast";
import { mergeVariants, type Variant } from "./rules";

const flat = (e: Parameters<typeof printExpr>[0]) => printExpr(e, 0, 0).replace(/\s+/g, " ").replace(/\( /g, "(").replace(/,? \)/g, ")").replace(/,? \]/g, "]");
const v = (group: string, test: string, expr: Parameters<typeof raw>[0] extends string ? ReturnType<typeof raw> : never): Variant => ({ group, test, expr });

describe("mergeVariants", () => {
  it("leaves the expression alone when no rule changes it", () => {
    const base = call("Text", [positional(raw("'a'"))]);
    expect(flat(mergeVariants(base, [v("text", "c", call("Text", [positional(raw("'a'"))]))]))).toBe("Text('a')");
  });

  it("puts the ternary on the exact argument a rule changes; first matching rule wins", () => {
    const text = (s: string, size?: string) => call("Text", [positional(raw(s)), ...(size ? [named("style", call("TextStyle", [named("fontSize", raw(size))]))] : [])]);
    const out = mergeVariants(text("'a'", "14"), [v("text", "c1", text("'b'", "14")), v("text", "c2", text("'c'", "14")), v("style.fontSize", "c3", text("'a'", "20"))]);
    expect(flat(out)).toBe("Text(c1 ? 'b' : c2 ? 'c' : 'a', style: TextStyle(fontSize: c3 ? 20 : 14))");
  });

  it("an earlier rule equal to the default still wins over a later one of the same property", () => {
    const t = (s: string) => call("Text", [positional(raw(s))]);
    expect(flat(mergeVariants(t("'a'"), [v("p", "c1", t("'a'")), v("p", "c2", t("'z'"))]))).toBe("Text(c1 ? 'a' : c2 ? 'z' : 'a')");
  });

  it("an argument that is not there is null, or its real default when it is not nullable", () => {
    const row = (...args: ReturnType<typeof named>[]) => call("Row", args);
    const out = mergeVariants(row(named("children", list([]))), [v("spacing", "c", row(named("spacing", raw("8")), named("children", list([])))), v("textDirection", "c2", row(named("textDirection", raw("TextDirection.rtl")), named("children", list([]))))]);
    expect(flat(out)).toBe("Row(spacing: c ? 8 : 0, textDirection: c2 ? TextDirection.rtl : null, children: [])");
  });

  it("merges an unset style bag piece by piece so several rules combine", () => {
    const style = (...args: ReturnType<typeof named>[]) => call("Text", [positional(raw("'x'")), named("style", call("TextStyle", args))]);
    const plain = call("Text", [positional(raw("'x'"))]);
    const out = mergeVariants(plain, [v("a", "c1", style(named("fontSize", raw("30")))), v("b", "c2", style(named("color", raw("red"))))]);
    expect(flat(out)).toBe("Text('x', style: TextStyle(fontSize: c1 ? 30 : null, color: c2 ? red : null))");
  });

  it("chooses a whole value constructor, and a whole expression when the outline differs", () => {
    const withColor = (c: string) => call("Box", [named("color", call("Color", [positional(raw(c))]))]);
    expect(flat(mergeVariants(withColor("0xFF000000"), [v("color", "c", withColor("0xFFFF0000"))]))).toBe("Box(color: c ? Color(0xFFFF0000) : Color(0xFF000000))");
    expect(flat(mergeVariants(call("ElevatedButton", [named("child", raw("x"))]), [v("icon", "c", call("ElevatedButton.icon", [named("child", raw("x"))]))]))).toBe("c ? ElevatedButton.icon(child: x) : ElevatedButton(child: x)");
  });
});
