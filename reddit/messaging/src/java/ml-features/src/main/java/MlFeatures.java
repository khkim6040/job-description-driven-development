import com.google.protobuf.Message;
import io.confluent.kafka.serializers.protobuf.KafkaProtobufDeserializer;
import java.time.Duration;
import java.util.List;
import java.util.Properties;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.common.serialization.StringDeserializer;

/**
 * ml-features reads post-events in its own consumer group with Confluent's Protobuf
 * deserializer, which fetches each schema from Schema Registry by the ID in the record. It only
 * decodes: poll() deserializes every record it returns.
 */
public class MlFeatures {
  public static void main(String[] args) {
    Properties props = new Properties();
    props.put("bootstrap.servers", env("KAFKA_BOOTSTRAP", "messaging-kafka-bootstrap:9092"));
    props.put("group.id", "ml-features");
    props.put("auto.offset.reset", "earliest");
    props.put("key.deserializer", StringDeserializer.class.getName());
    props.put("value.deserializer", KafkaProtobufDeserializer.class.getName());
    props.put("schema.registry.url", env("SCHEMA_REGISTRY_URL", "http://schema-registry:8081"));
    try (KafkaConsumer<String, Message> consumer = new KafkaConsumer<>(props)) {
      consumer.subscribe(List.of("post-events"));
      while (true) {
        consumer.poll(Duration.ofSeconds(1));
      }
    }
  }

  static String env(String key, String def) {
    String v = System.getenv(key);
    return v == null || v.isEmpty() ? def : v;
  }
}
