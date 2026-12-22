"""Reads constant data out of TypeScript without running it.

Supports literals, objects, arrays, member lookups in known constants, spreads, parameterless arrow functions
`list.filter(([x]) => x !== Known.Constant)` and calls to functions the caller provides.
Everything else raises, so a change upstream is noticed.
"""

from __future__ import annotations

from typing import Any

import tree_sitter_typescript
from tree_sitter import Language, Node, Parser

PARSER = Parser(Language(tree_sitter_typescript.language_typescript()))


class Unsupported(Exception):
    pass


def text(node: Node) -> str:
    return (node.text or b"").decode()


def declarations(source: bytes) -> dict[str, Node]:
    """Top-level constants, by name."""
    found = {}
    for statement in PARSER.parse(source).root_node.named_children:
        node = statement.child_by_field_name("declaration") if statement.type == "export_statement" else statement
        if node is None or node.type != "lexical_declaration":
            continue
        for item in node.named_children:
            name, value = item.child_by_field_name("name"), item.child_by_field_name("value")
            if item.type == "variable_declarator" and name and value:
                found[text(name)] = value
    return found


def evaluate(node: Node, scope: dict[str, Any]) -> Any:
    kind = node.type
    if kind in {"parenthesized_expression", "as_expression", "satisfies_expression"}:
        return evaluate(node.named_children[0], scope)
    if kind == "number":
        return float(text(node)) if "." in text(node) else int(text(node))
    if kind == "string":
        parts = [c for c in node.named_children]
        return "".join(text(c)[1:] if c.type == "escape_sequence" else text(c) for c in parts)
    if kind in {"true", "false"}:
        return kind == "true"
    if kind in {"null", "undefined"}:
        return None
    if kind == "identifier":
        if text(node) == "undefined":
            return None
        if text(node) in scope:
            return scope[text(node)]
        raise Unsupported(f"unknown name {text(node)}")
    if kind == "member_expression":
        target, name = node.child_by_field_name("object"), node.child_by_field_name("property")
        assert target and name
        value = evaluate(target, scope)
        if isinstance(value, dict) and text(name) in value:
            return value[text(name)]
        raise Unsupported(f"unknown member {text(node)}")
    if kind == "array":
        out: list[Any] = []
        for child in node.named_children:
            if child.type == "comment":
                continue
            if child.type == "spread_element":
                items = evaluate(child.named_children[0], scope)
                if not isinstance(items, list):
                    raise Unsupported("spread of something that is not a list")
                out += items
            else:
                out.append(evaluate(child, scope))
        return out
    if kind == "object":
        return obj(node, scope)
    if kind == "arrow_function":
        body = node.child_by_field_name("body")
        if body is None or body.type == "statement_block":
            raise Unsupported("a function with statements")
        return evaluate(body, scope)
    if kind == "call_expression":
        return call(node, scope)
    raise Unsupported(f"{kind}: {text(node)[:60]}")


def obj(node: Node, scope: dict[str, Any], only: set[str] | None = None) -> dict[str, Any]:
    """Evaluates an object, or just some of its keys."""
    out: dict[str, Any] = {}
    for child in node.named_children:
        if child.type == "pair":
            key, value = child.child_by_field_name("key"), child.child_by_field_name("value")
            assert key and value
            name = evaluate(key.named_children[0], scope) if key.type == "computed_property_name" else text(key).strip("'\"")
            if only is None or name in only:
                out[str(name)] = evaluate(value, scope)
        elif child.type == "spread_element" and only is None:
            out |= evaluate(child.named_children[0], scope)
        elif child.type == "shorthand_property_identifier" and (only is None or text(child) in only):
            out[text(child)] = evaluate_name(child, scope)
    return out


def evaluate_name(node: Node, scope: dict[str, Any]) -> Any:
    if text(node) in scope:
        return scope[text(node)]
    raise Unsupported(f"unknown name {text(node)}")


def call(node: Node, scope: dict[str, Any]) -> Any:
    target, args = node.child_by_field_name("function"), node.child_by_field_name("arguments")
    assert target and args
    if target.type == "identifier" and not args.named_children:
        return evaluate(target, scope)
    if target.type == "identifier" and callable(scope.get(text(target))):
        return scope[text(target)](*(evaluate(a, scope) for a in args.named_children))
    method = target.child_by_field_name("property")
    source = target.child_by_field_name("object")
    if method and source and text(method) == "filter" and len(args.named_children) == 1:
        test = args.named_children[0].child_by_field_name("body")
        if test and test.type == "binary_expression" and text(test.child_by_field_name("operator") or test) == "!==":
            left, right = test.child_by_field_name("left"), test.child_by_field_name("right")
            params = args.named_children[0].child_by_field_name("parameters")
            if left and right and params and text(params).replace(" ", "") == f"([{text(left)}])":
                banned = evaluate(right, scope)
                return [item for item in evaluate(source, scope) if item[0] != banned]
    raise Unsupported(f"call {text(node)[:60]}")
