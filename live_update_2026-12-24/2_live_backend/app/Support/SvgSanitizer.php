<?php

namespace App\Support;

/**
 * Rebuilds an uploaded SVG from an allow-list: drawing elements only. Scripts, event handlers,
 * foreignObject, external references and entity declarations never reach the disk.
 */
class SvgSanitizer
{
    private const NS = 'http://www.w3.org/2000/svg';

    private const ELEMENTS = [
        'svg', 'g', 'defs', 'symbol', 'use', 'title', 'desc', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
        'text', 'tspan', 'textpath', 'image', 'lineargradient', 'radialgradient', 'stop', 'pattern', 'clippath', 'mask', 'marker',
        'style', 'filter', 'feblend', 'fecolormatrix', 'fecomponenttransfer', 'fecomposite', 'fedropshadow', 'feflood',
        'fefunca', 'fefuncb', 'fefuncg', 'fefuncr', 'fegaussianblur', 'femerge', 'femergenode', 'femorphology', 'feoffset',
    ];

    /** Returns the cleaned file, or null when it is not a usable SVG. */
    public static function clean(string $svg): ?string
    {
        // Entities can hide markup and blow up memory; no logo needs them.
        if (stripos($svg, '<!ENTITY') !== false) {
            return null;
        }
        $svg = preg_replace('/<!DOCTYPE[^>\[]*>/i', '', $svg);
        if (stripos($svg, '<!DOCTYPE') !== false) {
            return null;
        }
        $doc = new \DOMDocument();
        $previous = libxml_use_internal_errors(true);
        $ok = $doc->loadXML($svg, LIBXML_NONET);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);
        $root = $ok ? $doc->documentElement : null;
        if (!$root || strtolower($root->localName) !== 'svg' || $root->namespaceURI !== self::NS) {
            return null;
        }
        self::walk($root);
        return $doc->saveXML($root) ?: null;
    }

    private static function walk(\DOMElement $el): void
    {
        foreach (iterator_to_array($el->attributes) as $attr) {
            if (!self::attributeOk($attr)) {
                $el->removeAttributeNode($attr);
            }
        }
        foreach (iterator_to_array($el->childNodes) as $child) {
            if ($child instanceof \DOMElement) {
                $allowed = $child->namespaceURI === self::NS && in_array(strtolower($child->localName), self::ELEMENTS, true)
                    && !(strtolower($child->localName) === 'style' && !self::cssOk($child->textContent));
                $allowed ? self::walk($child) : $el->removeChild($child);
            } elseif (!$child instanceof \DOMText) { // comments, processing instructions (CDATA is a DOMText)
                $el->removeChild($child);
            }
        }
    }

    private static function attributeOk(\DOMAttr $attr): bool
    {
        $name = strtolower($attr->localName);
        $value = trim($attr->value);
        if (str_starts_with($name, 'on')) {
            return false;
        }
        if ($name === 'href' || $name === 'src') {
            return str_starts_with($value, '#') || (bool) preg_match('#^data:image/(png|jpe?g|webp|gif);base64,#i', $value);
        }
        return self::cssOk($value);
    }

    /** No imports, scripts or references outside the file (url(#id) is fine). */
    private static function cssOk(string $css): bool
    {
        if (preg_match('/@import|expression\s*\(|javascript:|\\\\/i', $css)) {
            return false;
        }
        return !preg_match('/url\s*\(\s*["\']?\s*(?!["\'\s#])/i', $css);
    }
}
