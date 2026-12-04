#pragma once
#include <stddef.h>
#include <stdint.h>

enum { OWCodeParagraphLength = 256 };

// The destination holds length + length / OWCodeParagraphLength UTF-16 units.
// Map an insertion point in the original text to the same place in its display.
static inline size_t OWBreakCodeLines(const uint16_t *source, size_t length, uint16_t *dest,
                                      size_t caret, size_t *displayCaret) {
    size_t written = 0, column = 0;
    for (size_t i = 0; i < length; ++i) {
        uint16_t c = source[i];
        int newline = c == '\n' || c == '\r';
        if (column >= OWCodeParagraphLength && !newline && !(c >= 0xdc00 && c <= 0xdfff)) {
            dest[written++] = '\n';
            column = 0;
        }
        if (displayCaret && i == caret) *displayCaret = written;
        dest[written++] = c;
        column = newline ? 0 : column + 1;
    }
    if (displayCaret && caret == length) *displayCaret = written;
    return written;
}
