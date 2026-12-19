<script lang="ts">
  import '@fontsource/pt-sans/400.css';
  import '@fontsource/pt-sans/700.css';
  import '#lib/styles.css';
  import Header from '#lib/ui/Header.svelte';
  import Footer from '#lib/ui/Footer.svelte';
  let {data,children}=$props();
</script>
<Header config={data.config} session={data.session}/>
{@render children()}
<Footer config={data.config}/>
