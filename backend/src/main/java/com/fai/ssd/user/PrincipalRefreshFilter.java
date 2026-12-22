package com.fai.ssd.user;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Re-reads the account on every API call so that disabling a user or changing a role takes effect at once. */
@Component
@RequiredArgsConstructor
public class PrincipalRefreshFilter extends OncePerRequestFilter {

    private final UserRepository users;

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !request.getRequestURI().startsWith("/api/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Authentication current = SecurityContextHolder.getContext().getAuthentication();
        if (current != null && current.getPrincipal() instanceof CurrentUser principal) {
            var user = users.findById(principal.id()).filter(AppUser::isEnabled);
            var context = SecurityContextHolder.createEmptyContext();
            user.ifPresent(u -> context.setAuthentication(authenticate(u)));
            SecurityContextHolder.setContext(context);
            boolean passwordPending = user.map(AppUser::isMustChangePassword).orElse(false);
            if (passwordPending && !request.getRequestURI().startsWith("/api/auth/")) {
                response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                response.setContentType("application/json");
                response.getWriter().write("{\"message\":\"Change your temporary password first.\",\"fields\":{}}");
                return;
            }
        }
        chain.doFilter(request, response);
    }

    static Authentication authenticate(AppUser user) {
        return UsernamePasswordAuthenticationToken.authenticated(CurrentUser.of(user), null,
                List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole())));
    }
}
