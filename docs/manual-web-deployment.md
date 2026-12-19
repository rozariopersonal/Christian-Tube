# Manual web deployment

Web tests and Angular builds run automatically on develop and main pushes,
including changes outside the web directory. Release builds upload `web-dist`
for 30 days. Builds do not publish to Vercel. Mobile and backend release
steps retain their existing behavior.

## Deploy from a CI build

In GitHub Actions, open **Deploy Web Manually**, select **Run workflow**,
choose alpha, beta or prod, and enter the successful push run ID containing
`web-dist`. Alpha uses develop; beta and prod use main or a hotfix branch.
The workflow checks the source run and packages its artifact with the selected
channel configuration. It deploys to that project's production domain using
`--prod`, even for alpha and beta, because these are separate Vercel projects.
Configure the existing repository secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID`,
`VERCEL_ALPHA_PROJECT_ID`, `VERCEL_BETA_PROJECT_ID` and
`VERCEL_PROD_PROJECT_ID`. GitHub environments `web-alpha`, `web-beta` and
`web-prod` can be configured with required reviewers.

## Deploy from the Vercel dashboard

Vercel supports **Project → Deployments → Create Deployment** with a commit SHA
or branch. Select the intended project and branch configuration. This builds
and deploys from Git; it does not download the GitHub Actions artifact. For
separate projects, configure each project's production branch and its
`DEPLOY_ENV` (alpha, beta or prod) and API URL variables in Vercel before
using this path. Check the deployment target and domain: a nonproduction
branch normally creates a preview. Use the GitHub workflow above to publish
the tested CI artifact to the project's production domain.

`git.deploymentEnabled: false` disables automatic Git deployments for all
branches. It also prevents Vercel from running automatic builds on pushes;
GitHub Actions supplies the independent build. An Ignored Build Step that exits
zero cancels a build rather than producing a build without a deployment.
Keep the Git integration connected for dashboard creation, and ensure project
settings do not override the build command or cancel manual builds.

References: [Git configuration](https://vercel.com/docs/project-configuration/git-configuration),
[Dashboard deployments](https://vercel.com/docs/git),
[Deployment methods](https://vercel.com/docs/deployments).
