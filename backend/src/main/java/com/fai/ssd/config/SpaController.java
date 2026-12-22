package com.fai.ssd.config;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/** Serves the React entry page for client-side routes, so that deep links and refreshes work. */
@Controller
class SpaController {
    @GetMapping({"/login", "/report", "/my-reports", "/queue", "/database", "/database/*", "/map",
            "/brief", "/dashboard", "/inbox", "/admin", "/audit", "/password"})
    String index() {
        return "forward:/index.html";
    }
}
