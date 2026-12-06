package demo.feature

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull


class JsonTest {

    @Test
    fun `parses a flat event object`() {
        val parsed = Json.parseObject(
            """{"eventId":"e-1","userId":"u-1","category":"fashion","type":"CLICK","position":12,"eventTime":1764890000000}""",
        )
        assertEquals(6, parsed!!.size)
        assertEquals("u-1", (parsed["userId"] as JsonValue.Text).value)
        assertEquals(1764890000000.0, (parsed["eventTime"] as JsonValue.Number).value)
        assertEquals(12.0, (parsed["position"] as JsonValue.Number).value)
    }

    @Test
    fun `handles escapes and unicode`() {
        val parsed = Json.parseObject("""{"category":"caf\u00e9 \"bar\"","userId":"u-1"}""")
        assertEquals("café \"bar\"", (parsed!!["category"] as JsonValue.Text).value)
    }

    @Test
    fun `rejects malformed payloads`() {
        assertNull(Json.parseObject("""{"eventId":"""))
        assertNull(Json.parseObject("""{"eventId":"e-1"} trailing"""))
        assertNull(Json.parseObject("""not json at all"""))
        assertNull(Json.parseObject("""{"eventId":"unterminated}"""))
    }

    @Test
    fun `encodes nested values without losing their shape`() {
        val encoded = Json.encode(mapOf("a" to 1, "b" to "x\"y", "c" to null, "d" to listOf(1, 2)))
        assertEquals("""{"a":1,"b":"x\"y","c":null,"d":[1,2]}""", encoded)
    }

    @Test
    fun `round trips an event payload`() {
        val payload = """{"eventId":"e-1","userId":"u-1","itemId":"item-7","category":"books","type":"IMPRESSION","position":3,"eventTime":1764890000000}"""
        assertEquals(payload, Json.encode(Json.parseObject(payload)!!.mapValues { it.value }))
    }
}
