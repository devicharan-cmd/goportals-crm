module.exports = () => ({
  postcssPlugin: 'fix-generated-css',
  Once(root) {
    root.walkRules(rule => {
      if (rule.selector === 'img, svg, video, canvas, audio, iframe, embed, object') {
        const block = rule.nodes.some(node => node.type === 'decl' && node.prop === 'display' && node.value === 'block')
        if (block) rule.walkDecls('vertical-align', declaration => declaration.remove())
      }
    })
    root.walkDecls('-webkit-line-clamp', declaration => {
      const hasStandard = declaration.parent.nodes.some(node => node.type === 'decl' && node.prop === 'line-clamp')
      if (!hasStandard) declaration.cloneAfter({ prop: 'line-clamp' })
    })
  },
})
