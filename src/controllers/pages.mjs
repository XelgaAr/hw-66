const missing = (title, section) => ({ view: 'error.ejs', title, section, status: 404 })

export function pages(catalog) {
  return {
    async home() {
      const [feature, ...others] = await catalog.articles()
      return { view: 'index.ejs', title: 'Журнал о космосе', section: 'home', feature, others }
    },
    async users() {
      return { view: 'users/list.pug', title: 'Авторы', section: 'users', users: await catalog.users() }
    },
    async user(id) {
      const user = id && await catalog.user(id)
      return user ? {
        view: 'users/detail.pug', title: user.name, section: 'users', user, articles: await catalog.articles(id)
      } : missing('Автор не найден', 'users')
    },
    async articles() {
      return { view: 'articles/list.ejs', title: 'Все статьи', section: 'articles', articles: await catalog.articles() }
    },
    async article(id) {
      const article = id && await catalog.article(id)
      if (!article) return missing('Статья не найдена', 'articles')
      return {
        view: 'articles/detail.ejs', title: article.title, section: 'articles',
        article: { ...article, author: article.authorId && await catalog.user(article.authorId) }
      }
    }
  }
}
