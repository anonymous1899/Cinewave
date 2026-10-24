import base64
import json
import time
import unittest
from unittest.mock import Mock, patch
from fastapi import HTTPException
from backend import moviebox_server as server

class MovieBoxTests(unittest.TestCase):
    def test_guest_mode_and_expired_account_session_are_distinct(self):
        with patch.object(server, 'TOKEN', ''):
            self.assertTrue(server.health()['configured'])
            self.assertEqual(server.health()['mode'], 'guest')
        claims = base64.urlsafe_b64encode(json.dumps({'exp': time.time() - 10}).encode()).decode().rstrip('=')
        with patch.object(server, 'TOKEN', f'header.{claims}.signature'):
            self.assertIn('expired', server.configuration_error())
            self.assertFalse(server.health()['configured'])

    def test_dub_subject_and_resource_reach_normal_playback_request(self):
        session = {'content': Mock(), 'stream': Mock()}
        session['content'].get_movie_detail.return_value = {'code': 0, 'data': {'subjectType': 2}}
        session['stream'].get_play_info.return_value = {'code': 0, 'data': {'streams': [{'url': 'https://example.test/video.m3u8'}]}}
        with patch.object(server, 'get_session', return_value=session):
            result = server.stream('dub-subject', 2, 4, '', 'hindi-resource', None)
        session['stream'].get_play_info.assert_called_once_with('dub-subject', season=2, episode=4, resource_id='hindi-resource')
        self.assertEqual(result['url'], 'https://example.test/video.m3u8')

    def test_notice_and_protected_url_reconstruction_are_rejected(self):
        for stream in [
            {'url': 'https://example.test/80da52722ee7de7a4303290af6783424.mp4', 'signCookie': 'urlprefix=encoded'},
            {'signCookie': 'urlprefix=encoded'},
        ]:
            with self.assertRaises(HTTPException):
                server.playable_response({'code': 0, 'data': {'streams': [stream]}})
        paths = {getattr(route, 'path', '') for route in server.app.routes}
        self.assertNotIn('/download/{subject_id}', paths)
        self.assertNotIn('/launch-player', paths)

    def test_detail_preserves_real_dub_metadata(self):
        content = Mock()
        content.get_movie_detail.return_value = {'data': {'subjectId': 'original', 'title': 'Test', 'dubs': [{'subjectId': 'dub-id', 'lanName': 'Hindi'}]}}
        session = {'content': content}
        with patch.object(server, 'get_session', return_value=session):
            detail = server.detail('original', session_id=None)
        self.assertEqual(detail['data']['languages'], [{'id': None, 'subjectId': 'dub-id', 'name': 'Hindi', 'type': 'dub'}])
