import unittest
from fastapi import HTTPException
from backend.archive_source import playable_files, map_item, identifier

class ArchiveTests(unittest.TestCase):
 def test_restricted_video_is_rejected(self):
  with self.assertRaises(HTTPException): playable_files({'metadata':{'access-restricted-item':'true'},'files':[{'name':'video.mp4'}]})
 def test_private_and_traversal_files_are_excluded(self):
  files=playable_files({'files':[{'name':'../bad.mp4'},{'name':'secret.mp4','private':'true'},{'name':'film.mp4','format':'h.264','size':'123'}]})
  self.assertEqual([f['name'] for f in files],['film.mp4'])
 def test_identifier_and_html_normalization(self):
  self.assertEqual(map_item({'identifier':'classic','title':'A &amp; B','description':'<b>Story</b>'})['id'],'ia:classic')
  with self.assertRaises(HTTPException): identifier('../invalid')
