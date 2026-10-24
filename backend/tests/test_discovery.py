import unittest
from backend.discovery import create_router

class DiscoveryTests(unittest.TestCase):
    def setUp(self):
        self.calls=[]
        def upstream(path, params=None, **kwargs):
            self.calls.append((path,params))
            return [{'id':1,'name':'Action'}] if path=='genres' else {'titles':[{'id':42}]}
        router=create_router(upstream,lambda rows:[{'id':r['id'],'title':'Film'} for r in rows],lambda ident:{'similar_titles':[ident,8,8,9]})
        self.discover=next(r.endpoint for r in router.routes if r.path=='/discover/{category}')
        self.related=next(r.endpoint for r in router.routes if r.path=='/recommendations/{title_id}')
    def test_distinct_types_and_pagination(self):
        self.assertEqual(len(self.discover('home',2)['data']['list']),2)
        self.assertEqual([p['types'] for path,p in self.calls],['movie','tv_series,tv_miniseries'])
        self.assertTrue(all(p['page']==2 for _,p in self.calls))
    def test_recommendations_deduplicate_and_exclude_current(self):
        self.assertEqual([r['id'] for r in self.related(7)['data']['items']],[8,9])
    def test_genres_resolved_from_watchmode(self):
        self.discover('action',1)
        self.assertEqual(self.calls[-1][1]['genres'],'1')
