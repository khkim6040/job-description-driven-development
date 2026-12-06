package demo.feature

/**
 * A deliberately small JSON codec.
 *
 * The pipeline's only JSON job is the flat event envelope it produces and consumes, and this
 * demo keeps its dependency list to kafka-clients + lettuce (no Spring, no Jackson), so the
 * codec is here instead of a library. It accepts objects, arrays, strings, numbers, booleans
 * and null; the event contract itself only uses flat scalars.
 */
sealed interface JsonValue {
    data class Text(val value: String) : JsonValue
    data class Number(val value: Double) : JsonValue
    data class Bool(val value: Boolean) : JsonValue
    data object Null : JsonValue
}

object Json {

    /** Parses a JSON object, or returns null when the payload is not one. */
    fun parseObject(input: String): Map<String, JsonValue>? = try {
        Parser(input).parseTopLevel()
    } catch (e: IllegalArgumentException) {
        null
    }

    /** Renders a value; maps become objects, iterables arrays, numbers keep their integer form. */
    fun encode(value: Any?): String = StringBuilder().also { write(it, value) }.toString()

    private fun write(out: StringBuilder, value: Any?) {
        when (value) {
            null -> out.append("null")
            is JsonValue -> write(out, value.toRaw())
            is String -> writeString(out, value)
            is Boolean -> out.append(value)
            is Int, is Long, is Short, is Byte -> out.append(value.toString())
            is Double -> {
                if (value.isFinite() && value == kotlin.math.floor(value) && kotlin.math.abs(value) < 1e15) {
                    out.append(value.toLong())
                } else {
                    out.append(value)
                }
            }
            is Float -> write(out, value.toDouble())
            is Number -> out.append(value)
            is Map<*, *> -> {
                out.append('{')
                var first = true
                for ((k, v) in value) {
                    if (!first) out.append(',')
                    first = false
                    writeString(out, k.toString())
                    out.append(':')
                    write(out, v)
                }
                out.append('}')
            }
            is Iterable<*> -> {
                out.append('[')
                var first = true
                for (item in value) {
                    if (!first) out.append(',')
                    first = false
                    write(out, item)
                }
                out.append(']')
            }
            else -> writeString(out, value.toString())
        }
    }

    private fun JsonValue.toRaw(): Any? = when (this) {
        is JsonValue.Text -> value
        is JsonValue.Number -> value
        is JsonValue.Bool -> value
        JsonValue.Null -> null
    }

    private fun writeString(out: StringBuilder, text: String) {
        out.append('"')
        for (ch in text) {
            when (ch) {
                '"' -> out.append("\\\"")
                '\\' -> out.append("\\\\")
                '\n' -> out.append("\\n")
                '\r' -> out.append("\\r")
                '\t' -> out.append("\\t")
                else -> if (ch < ' ') out.append("\\u%04x".format(ch.code)) else out.append(ch)
            }
        }
        out.append('"')
    }

    private class Parser(private val text: String) {
        private var pos = 0

        fun parseTopLevel(): Map<String, JsonValue> {
            skipWhitespace()
            val map = parseObjectBody()
            skipWhitespace()
            require(pos == text.length) { "trailing characters at offset $pos" }
            return map
        }

        private fun parseObjectBody(): Map<String, JsonValue> {
            expect('{')
            val map = LinkedHashMap<String, JsonValue>()
            skipWhitespace()
            if (peek() == '}') {
                pos++
                return map
            }
            while (true) {
                skipWhitespace()
                val key = parseString()
                skipWhitespace()
                expect(':')
                skipWhitespace()
                map[key] = parseValue()
                skipWhitespace()
                when (peek()) {
                    ',' -> pos++
                    '}' -> {
                        pos++
                        return map
                    }
                    else -> throw IllegalArgumentException("expected , or } at offset $pos")
                }
            }
        }

        private fun parseValue(): JsonValue {
            skipWhitespace()
            return when (val ch = peek()) {
                '"' -> JsonValue.Text(parseString())
                '{' -> {
                    // Nested objects are accepted but flattened to a JSON string; the event
                    // contract never uses them, and rejecting them would make a malformed
                    // payload ambiguous with an extended one.
                    val nested = parseObjectBody()
                    JsonValue.Text(Json.encode(nested.mapValues { it.value.toRaw() }))
                }
                '[' -> {
                    val items = parseArray()
                    JsonValue.Text(Json.encode(items.map { it.toRaw() }))
                }
                't' -> {
                    literal("true"); JsonValue.Bool(true)
                }
                'f' -> {
                    literal("false"); JsonValue.Bool(false)
                }
                'n' -> {
                    literal("null"); JsonValue.Null
                }
                else -> {
                    if (ch == '-' || ch.isDigit()) JsonValue.Number(parseNumber()) else {
                        throw IllegalArgumentException("unexpected character '$ch' at offset $pos")
                    }
                }
            }
        }

        private fun parseArray(): List<JsonValue> {
            expect('[')
            val items = ArrayList<JsonValue>()
            skipWhitespace()
            if (peek() == ']') {
                pos++
                return items
            }
            while (true) {
                items.add(parseValue())
                skipWhitespace()
                when (peek()) {
                    ',' -> pos++
                    ']' -> {
                        pos++
                        return items
                    }
                    else -> throw IllegalArgumentException("expected , or ] at offset $pos")
                }
            }
        }

        private fun parseString(): String {
            expect('"')
            val out = StringBuilder()
            while (pos < text.length) {
                when (val ch = text[pos++]) {
                    '"' -> return out.toString()
                    '\\' -> {
                        require(pos < text.length) { "unterminated escape" }
                        when (val esc = text[pos++]) {
                            '"' -> out.append('"')
                            '\\' -> out.append('\\')
                            '/' -> out.append('/')
                            'b' -> out.append('\b')
                            'f' -> out.append('\u000c')
                            'n' -> out.append('\n')
                            'r' -> out.append('\r')
                            't' -> out.append('\t')
                            'u' -> {
                                require(pos + 4 <= text.length) { "truncated \\u escape" }
                                val code = text.substring(pos, pos + 4).toIntOrNull(16)
                                    ?: throw IllegalArgumentException("bad \\u escape")
                                out.append(code.toChar())
                                pos += 4
                            }
                            else -> throw IllegalArgumentException("bad escape \\$esc")
                        }
                    }
                    else -> out.append(ch)
                }
            }
            throw IllegalArgumentException("unterminated string")
        }

        private fun parseNumber(): Double {
            val start = pos
            if (peek() == '-') pos++
            while (pos < text.length && text[pos].isDigit()) pos++
            if (pos < text.length && text[pos] == '.') {
                pos++
                while (pos < text.length && text[pos].isDigit()) pos++
            }
            if (pos < text.length && (text[pos] == 'e' || text[pos] == 'E')) {
                pos++
                if (pos < text.length && (text[pos] == '+' || text[pos] == '-')) pos++
                while (pos < text.length && text[pos].isDigit()) pos++
            }
            return text.substring(start, pos).toDoubleOrNull()
                ?: throw IllegalArgumentException("bad number at offset $start")
        }

        private fun literal(word: String) {
            require(text.startsWith(word, pos)) { "expected $word at offset $pos" }
            pos += word.length
        }

        private fun expect(ch: Char) {
            require(pos < text.length && text[pos] == ch) { "expected '$ch' at offset $pos" }
            pos++
        }

        private fun peek(): Char = if (pos < text.length) text[pos] else '\u0000'

        private fun skipWhitespace() {
            while (pos < text.length && text[pos].isWhitespace()) pos++
        }
    }
}
