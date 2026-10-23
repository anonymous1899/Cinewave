import unittest
from unittest.mock import patch


class EmbedMetadataTests(unittest.TestCase):
 def setUp(self):
  from backend import watchmode_server
  global server
  server=watchmode_server
 def test_tmdb_ids_are_not_watchmode_ids(self):
  result=server.map_title({'id':3173903,'title':'Breaking Bad','type':'tv_series','tmdb_id':1396,'tmdb_type':'tv'})
  self.assertEqual(result['id'],'3173903')
  self.assertEqual(result['tmdbId'],1396)
  self.assertEqual(result['tmdbType'],'tv')
 def test_episodes_group_and_sort_without_sources(self):
  with patch.object(server,'upstream',return_value=[{'id':2,'season_number':2,'episode_number':3,'name':'Third'},{'id':1,'season_number':1,'episode_number':1,'name':'Pilot'},{'season_number':0,'episode_number':1}]) as upstream:
   result=server.episodes(3173903)['data']['seasons']
  self.assertEqual([s['seasonNumber'] for s in result],[1,2])
  self.assertEqual(result[1]['episodes'][0]['episodeNumber'],'3')
  self.assertEqual(upstream.call_args.args[1],{'include_sources':'false'})
