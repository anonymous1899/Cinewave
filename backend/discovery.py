"""Paged discovery and related titles, using the existing cached Watchmode adapter."""
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException, Query

# Metadata languages describe the title, never the player's available audio tracks.
LANGUAGES = {
    'bollywood': 'hi', 'hollywood': 'en', 'korean': 'ko',
    'international': 'hi,ko,ja,zh,tr,es,fr,de,ar,pt,ta,te', 'anime-jp': 'ja',
}
LABELS = {'movies':'Popular movies', 'western':'Popular series', 'action':'Action & adventure',
          'comedy':'Comedy night', 'horror':'Horror & suspense', 'anime':'Animation',
          'rankings':'Top rated picks', 'bollywood':'Bollywood', 'hollywood':'Hollywood',
          'korean':'Korean Dramas', 'international':'International Movies',
          'anime-jp':'Anime', 'worldwide':'Trending Worldwide'}


def create_router(upstream, enrich, title_detail):
    router = APIRouter()

    def collection(category, page=1):
        types = 'tv_series,tv_miniseries' if category in ('western', 'korean') else 'movie,tv_series,tv_miniseries' if category in ('bollywood', 'anime-jp', 'worldwide') else 'movie'
        params = {'types': types,
                  'sort_by': 'popularity_desc', 'limit': 16, 'page': page,
                  'release_date_end': int(datetime.now(timezone.utc).strftime('%Y%m%d'))}
        if category in LANGUAGES:
            params['languages'] = LANGUAGES[category]
        genre_name = {'action': 'action', 'comedy': 'comedy', 'horror': 'horror', 'anime': 'animation', 'anime-jp': 'animation', 'korean': 'drama'}.get(category)
        if genre_name:
            genres = upstream('genres', ttl=604800)
            match = next((g['id'] for g in genres if g.get('name', '').lower() == genre_name), None)
            if match is None:
                return []
            params['genres'] = str(match)
        if category == 'rankings':
            params['user_rating_low'] = 8
        raw = upstream('list-titles', params)
        return enrich(raw.get('titles') or [])

    @router.get('/discover/{category}')
    def discover(category: str, page: int = Query(1, ge=1, le=100)):
        if category == 'home':
            movies, series = collection('movies', page), collection('western', page)
            sections = [{'title':'Popular movies', 'items':movies}, {'title':'Popular series', 'items':series}]
        elif category in LABELS:
            sections = [{'title':LABELS[category], 'items':collection(category, page)}]
        else:
            raise HTTPException(404, 'Unknown discovery category.')
        return {'code':0, 'data':{'list':sections}, 'page':page}

    @router.get('/recommendations/{title_id}')
    def recommendations(title_id: int):
        details = title_detail(title_id)
        ids = []
        for value in details.get('similar_titles') or []:
            if str(value).isdigit() and int(value) != title_id and int(value) not in ids:
                ids.append(int(value))
        result = enrich([{'id':ident} for ident in ids[:8]])
        return {'code':0, 'data':{'items':[t for t in result if t.get('title') != 'Untitled']}}

    return router
