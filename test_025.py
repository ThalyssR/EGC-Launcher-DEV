import unittest
from unittest.mock import patch
import httpdiag


class PrivateJavaTests(unittest.TestCase):
    def test_diagnostics_no_sensitive_url(self):
        with patch.object(httpdiag, '_log') as log:
            httpdiag.record(
                'https://api.github.com/repos/private-owner/private-repo/releases/latest?token=secret'
            )

            args = str(log.info.call_args)

            self.assertIn('source=%s method=%s status=%s remaining=%s', args)
            self.assertNotIn('secret', args)
            self.assertNotIn('private-owner', args)


if __name__ == '__main__':
    unittest.main()
