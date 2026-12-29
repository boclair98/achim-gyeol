package kr.briefly.config

import kr.briefly.service.EditorialOperationsService
import kr.briefly.web.AdminAuthorizer
import kr.briefly.web.EditorialController
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.context.TestPropertySource
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.header
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.context.WebApplicationContext
import org.springframework.web.servlet.config.annotation.EnableWebMvc
import java.util.UUID

@SpringJUnitWebConfig(EditorialCorsTest.Config::class)
@TestPropertySource(properties = ["app.cors.allowed-origins=https://reader.example, https://studio.example"])
class EditorialCorsTest @Autowired constructor(context: WebApplicationContext) {
    @Configuration(proxyBeanMethods = false)
    @EnableWebMvc
    @Import(WebConfig::class)
    class Config {
        @Bean fun editorial() = EditorialController(
            mock(EditorialOperationsService::class.java), AdminAuthorizer(UUID.randomUUID().toString()),
        )
    }

    private val mvc = MockMvcBuilders.webAppContextSetup(context).build()
    private val story = "/api/admin/editorial/stories/4587"
    private val origin = "https://studio.example"

    private fun preflight(site: String) = options(story)
        .header("Origin", site)
        .header("Access-Control-Request-Method", "PATCH")
        .header("Access-Control-Request-Headers", "content-type,x-briefing-admin-token")

    @Test
    fun `등록한 편집실은 기사 검수 요청을 보내고 다른 출처는 거절한다`() {
        mvc.perform(preflight(origin))
            .andExpect(status().isOk)
            .andExpect(header().string("Access-Control-Allow-Origin", origin))
        mvc.perform(preflight("https://unlisted.example"))
            .andExpect(status().isForbidden)
            .andExpect(header().doesNotExist("Access-Control-Allow-Origin"))
    }

    @Test
    fun `등록한 출처여도 기사 수정에는 별도로 인증이 필요하다`() {
        mvc.perform(patch(story).header("Origin", origin).contentType(MediaType.APPLICATION_JSON)
            .content("""{"actor":"test","update":{"state":"HELD"}}"""))
            .andExpect(header().string("Access-Control-Allow-Origin", origin))
            .andExpect(status().isForbidden)
    }
}
