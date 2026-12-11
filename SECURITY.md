# Security Policy

## Supported Versions

We release security updates for the following versions:

| Version | Supported          |
| ------- | ------------------ |
| 1.x.x   | :white_check_mark: |
| < 1.0   | :x:                |

## Reporting a Vulnerability

We take security vulnerabilities seriously. If you discover a security issue, please report it responsibly.

### How to Report

**DO NOT** create a public GitHub issue for security vulnerabilities.

Instead, please:

1. **Email**: Send details to yourharbook@gmail.com
2. **Encrypt**: Use our PGP key (fingerprint: `XXXX XXXX XXXX XXXX`)
3. **Include**:
   - Description of the vulnerability
   - Steps to reproduce
   - Potential impact
   - Suggested fix (if any)

### What to Expect

- **Acknowledgment**: We'll acknowledge receipt within 24 hours
- **Assessment**: Initial assessment within 72 hours
- **Updates**: Regular updates on progress
- **Resolution**: Target resolution within 30 days
- **Disclosure**: Coordinated disclosure after fix is released

### Responsible Disclosure

We follow responsible disclosure practices:

1. Report the vulnerability privately
2. Allow reasonable time for a fix
3. Coordinate disclosure timing
4. Credit reporters (unless anonymity requested)

## Security Measures

### Authentication & Authorization

- JWT tokens with short expiration
- Refresh token rotation
- Password hashing with bcrypt (cost factor 12)
- Role-based access control (RBAC)
- Permission-based authorization

### Data Protection

- TLS 1.3 for all connections
- Encrypted sensitive data at rest (AES-256-GCM)
- Secure key management
- Regular security audits
- PCI DSS compliance for payments

### Input Validation

- Server-side validation on all inputs
- SQL injection prevention (Prisma ORM)
- XSS protection
- CSRF tokens on all forms
- File upload validation

### Rate Limiting

- API rate limiting per user/IP
- Brute force protection
- DDoS mitigation
- Resource usage limits

### Monitoring & Logging

- Security event logging
- Anomaly detection
- Audit trails for sensitive operations
- Real-time alerts for suspicious activity

## Security Best Practices for Users

### For Platform Administrators

1. **Use strong passwords**: Minimum 12 characters with mixed case, numbers, symbols
2. **Enable 2FA**: Use authenticator app, not SMS
3. **Review audit logs**: Check for suspicious activity regularly
4. **Limit admin accounts**: Only grant admin access when necessary
5. **Keep software updated**: Apply security updates promptly
6. **Backup regularly**: Maintain encrypted backups
7. **Review permissions**: Audit user permissions periodically

### For Content Creators

1. **Use unique passwords**: Don't reuse passwords across services
2. **Enable 2FA**: Protect your account
3. **Review sessions**: Check active sessions regularly
4. **Secure API keys**: Never commit secrets to code
5. **Validate uploads**: Only upload trusted files

### For Readers/Users

1. **Strong passwords**: Use a password manager
2. **2FA enabled**: When available
3. **Verify emails**: Check sender before clicking links
4. **Report suspicious activity**: Use the report feature
5. **Keep browser updated**: Security patches matter

## Compliance

### GDPR (EU)

- Right to access personal data
- Right to rectification
- Right to erasure ("right to be forgotten")
- Right to data portability
- Right to object to processing
- Data Protection Officer appointed

### CCPA (California)

- Right to know what data is collected
- Right to delete personal information
- Right to opt-out of data sales
- Non-discrimination for exercising rights

### PCI DSS

- Level 1 compliance for payment processing
- Regular security scans
- Secure cardholder data handling
- Annual compliance validation

## Security Updates

### Receiving Updates

- **GitHub Releases**: Watch releases for security patches
- **Email List**: Subscribe to security-announce@example.com
- **RSS Feed**: [Security RSS](https://github.com/Harbook/Harbook/security/advisories.atom)

### Update Process

1. **Backup**: Always backup before updating
2. **Review**: Read release notes
3. **Test**: Test in staging first
4. **Deploy**: Apply updates during maintenance window
5. **Verify**: Confirm everything works
6. **Monitor**: Watch for issues post-update

## Bug Bounty Program

We currently do not have a formal bug bounty program, but we appreciate and acknowledge security researchers who responsibly disclose vulnerabilities.

### Recognition

Security researchers who report valid vulnerabilities will be:

- Credited in release notes (unless anonymity requested)
- Listed in our Security Hall of Fame
- Sent a thank-you gift (for critical vulnerabilities)

## Third-Party Security

### Dependencies

- Regular dependency audits with `npm audit`
- Automated updates via Dependabot
- Vulnerability scanning in CI/CD
- Manual review of critical dependencies

### External Services

- Vetted third-party integrations
- Regular security reviews
- Data processing agreements (DPAs)
- SOC 2 / ISO 27001 preferred

## Incident Response

### Response Team

- Security Lead
- Engineering Lead
- Communications Lead
- Legal Counsel (as needed)

### Response Process

1. **Detection**: Identify and classify the incident
2. **Containment**: Limit impact and spread
3. **Investigation**: Determine root cause
4. **Remediation**: Fix the vulnerability
5. **Recovery**: Restore normal operations
6. **Lessons Learned**: Improve processes

### Communication

- **Internal**: Immediate notification to response team
- **Users**: Notification within 72 hours if data compromised
- **Public**: Disclosure after fix is deployed
- **Regulators**: As required by law

## Contact

- **Security Email**: yourharbook@gmail.com
- **PGP Key**: [Download PGP Key](security@example.com.asc)
- **Emergency**: +1-555-SECURITY (for critical incidents only)

## Resources

- [OWASP Top 10](https://owasp.org/www-project-top-ten/)
- [CWE Top 25](https://cwe.mitre.org/top25/)
- [NIST Cybersecurity Framework](https://www.nist.gov/cyberframework)

---

Last updated: 2026-11-26

This security policy is reviewed and updated quarterly.
