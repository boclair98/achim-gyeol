package kr.briefly.config

import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Configuration
import org.springframework.web.servlet.config.annotation.CorsRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer

@Configuration
class WebConfig(
    @Value("\${app.cors.allowed-origins:http://localhost:3000,https://morningnews.coders.kr}") private val origins: String,
) : WebMvcConfigurer {
    override fun addCorsMappings(registry: CorsRegistry) {
        val sites = origins.split(',').map(String::trim).toTypedArray()
        // The reverse proxy passes the public Origin but targets the internal
        // service host. Only the article review route needs a PATCH policy.
        registry.addMapping("/api/admin/editorial/stories/{id}")
            .allowedOrigins(*sites)
            .allowedMethods("PATCH", "OPTIONS")
            .allowedHeaders("Content-Type", "X-Briefing-Admin-Token")
        registry.addMapping("/api/**")
            .allowedOrigins(*sites)
            .allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS")
            .allowedHeaders("*")
    }
}
