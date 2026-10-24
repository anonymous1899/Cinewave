import unittest
from unittest.mock import Mock, patch
from fastapi import HTTPException
from backend.artwork import allowed, artwork, cache

class ArtworkTests(unittest.TestCase):
    def test_host_validation(self):
        self.assertTrue(allowed('https://image.tmdb.org/t/p/w342/a.jpg'))
        self.assertTrue(allowed('https://pbcdn.aoneroom.com/image/person.jpeg'))
        self.assertFalse(allowed('https://pbcdn.aoneroom.com.attacker.test/image/person.jpeg'))
        for url in ['http://image.tmdb.org/a', 'https://image.tmdb.org.attacker.test/a', 'http://localhost/', 'https://image.tmdb.org:123/a', 'https://user:pass@image.tmdb.org/a']:
            self.assertFalse(allowed(url))
    def test_returns_only_image_bytes_and_caches(self):
        cache.clear()
        response=Mock(status_code=200, headers={'Content-Type':'image/jpeg'})
        response.iter_content.return_value=[b'image']
        manager=Mock(); manager.__enter__=Mock(return_value=response); manager.__exit__=Mock(return_value=False)
        with patch('backend.artwork.requests.get',return_value=manager) as get:
            self.assertEqual(artwork('https://image.tmdb.org/test').body,b'image')
            self.assertEqual(artwork('https://image.tmdb.org/test').body,b'image')
            get.assert_called_once()
            self.assertFalse(get.call_args.kwargs['allow_redirects'])
    def test_rejects_redirects_and_html(self):
        for status,mime in [(302,'image/jpeg'),(200,'text/html')]:
            response=Mock(status_code=status,headers={'Content-Type':mime})
            manager=Mock(); manager.__enter__=Mock(return_value=response); manager.__exit__=Mock(return_value=False)
            with patch('backend.artwork.requests.get',return_value=manager), self.assertRaises(HTTPException):
                artwork('https://image.tmdb.org/rejected')
