import importlib
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

class WatchmodeAdapterTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cache_root=Path(__file__).resolve().parents[1]/'.cache'
        cache_root.mkdir(exist_ok=True)
        cls.temp = tempfile.TemporaryDirectory(dir=cache_root)
        cls.environment = patch.dict(os.environ, {'WATCHMODE_CACHE_DIR':cls.temp.name, 'WATCHMODE_API_KEY':'test-key'})
        cls.environment.start()
        cls.server = importlib.import_module('backend.watchmode_server')

    @classmethod
    def tearDownClass(cls):
        cls.environment.stop()
        cls.temp.cleanup()

    def test_title_mapping_preserves_provider_and_backdrop(self):
        result=self.server.map_title({'id':123,'title':'A Series','type':'tv_series','year':2020,'runtime_minutes':42,'poster':'https://example.com/p.jpg','backdrop':'https://example.com/b.jpg'})
        self.assertEqual(result['id'],'123')
        self.assertEqual(result['provider'],'watchmode')
        self.assertEqual(result['subjectType'],2)
        self.assertEqual(result['runtime'],'42 min')
        self.assertTrue(result['backdrop'].endswith('b.jpg'))

    def test_metadata_languages_never_become_playback_audio_tracks(self):
        result=self.server.map_title({'id':42,'title':'Hindi film','original_language':'hi','languages':['hi','en']})
        self.assertNotIn('languages',result)

    def test_search_preserves_original_script_without_language_or_region_filter(self):
        with patch.object(self.server,'upstream',return_value={'title_results':[{'id':42}]} ) as upstream, patch.object(self.server,'enrich',return_value=[]):
            self.server.search('  기생충  ')
        self.assertEqual(upstream.call_args.args[1],{'search_field':'name','search_value':'기생충','types':'movie,tv'})

    def test_sources_exclude_non_web_links(self):
        data=[{'source_id':1,'name':'Provider','type':'sub','region':'US','web_url':'https://example.com/watch/1'}, {'source_id':2,'web_url':'javascript:alert(1)'}]
        with patch.object(self.server,'upstream',return_value=data):
            result=self.server.sources(123)['data']
        self.assertEqual(len(result),1)
        self.assertEqual(result[0]['region'],'US')
        self.assertEqual(result[0]['type'],'sub')

    def test_disk_cache_avoids_repeat_credit_spending(self):
        response=Mock(ok=True)
        response.json.return_value={'titles':[{'id':1}]}
        with patch.object(self.server.requests,'get',return_value=response) as get:
            self.assertEqual(self.server.upstream('test-cache',{'limit':1}),response.json.return_value)
            self.assertEqual(self.server.upstream('test-cache',{'limit':1}),response.json.return_value)
        get.assert_called_once()
        self.assertEqual(get.call_args.kwargs['headers'],{'X-API-Key':'test-key'})
        self.assertNotIn('apiKey',get.call_args.kwargs['params'])

    def test_expired_response_is_not_reused(self):
        self.server.save('expired',{}, {'old':True},ttl=-1)
        self.assertIsNone(self.server.cached('expired',{}))

    def test_stream_endpoint_does_not_pretend_provider_links_are_video(self):
        with self.assertRaises(self.server.HTTPException) as error:
            self.server.stream(123)
        self.assertEqual(error.exception.status_code,409)

    def test_cast_endpoint_filters_crew_and_orders_billing(self):
        people=[{'type':'Crew','full_name':'Director','role':'Director'}, {'type':'Cast','full_name':'Second','role':'B','order':2}, {'type':'Cast','full_name':'First','role':'A','order':1}]
        with patch.object(self.server,'upstream',return_value=people):
            result=self.server.credits(123)['data']['cast']
        self.assertEqual([p['name'] for p in result],['First','Second'])
        self.assertEqual(result[0]['role'],'A')

    def test_portrait_requires_matching_person_and_trusted_image_host(self):
        data={'type':'standard','title':'Example Actor','description':'British actor','thumbnail':{'source':'https://upload.wikimedia.org/wikipedia/commons/photo.jpg'}}
        response=Mock(ok=True); response.json.return_value=data
        with patch.object(self.server,'cached',return_value=None), patch.object(self.server,'save'), patch.object(self.server.requests,'get',return_value=response):
            self.assertTrue(self.server.portrait('Example Actor')['data']['avatar'])
            self.assertEqual(self.server.portrait('Different Actor')['data']['avatar'],'')
            data['thumbnail']['source']='https://untrusted.example/photo.jpg'
            self.assertEqual(self.server.portrait('Example Actor')['data']['avatar'],'')

if __name__=='__main__':
    unittest.main()
